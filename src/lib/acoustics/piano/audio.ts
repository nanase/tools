/**
 * ピアノの音を Web Audio API で鳴らす: 打鍵のモデルの計算（Worker、synth.ts）→ AudioWorklet（worklet.ts、ステレオと残響）
 * → 音量 → 出力。Worker の結果は MessagePort で AudioWorklet へ直接届く。
 * AudioContext は鍵を押した操作の中で作る（自動再生の制限）。鳴らしていない間は止めて CPU を休ませる
 */

import { makeContext, WorkletHost } from '@lib/audio/context';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import type { ReverbSpec } from '@lib/audio/reverb';
import { handheld } from '@lib/ui/device';
import { roomLow } from './bass';
import type { BoardDesc } from './engine';
import { makePiano, type Piano, type PianoSpec, type StringView, strikeKey } from './model';
import { KEY_LO } from './strings';
import type { SynthIn, SynthOut } from './synth';
import type { PnMsg } from './worklet';
import workletUrl from './worklet.ts?worker&url';

/** 最後の音から止めるまでの時間 [ms] */
const IDLE_MS = 60000;
/** リミッタの後ろで下げる量 [dB]（低音の ff が続いてもフルスケールを超えないように） */
const TRIM = -1;
/**
 * スマートフォンとタブレットでのサンプリング周波数 [Hz]。48 kHz では計算が間に合わない機器がある（Android の Chrome は
 * 遅れた分を後でまとめて計算し、時計だけが出力より先へ進んで、曲が音のないまま速く進む）。弦のモードは 12 kHz まで
 * （model.ts の F_MAX）なので、32 kHz でも同じモードを鳴らせる
 */
const FS_HANDHELD = 32000;

/** AudioContext を作る（スマートフォンとタブレットでは FS_HANDHELD。指定できないブラウザでは装置の値で） */
const newContext = (): AudioContext | null =>
  makeContext(handheld() ? { latencyHint: 'interactive', sampleRate: FS_HANDHELD } : { latencyHint: 'interactive' });

export class PianoAudio {
  private readonly wk = new WorkletHost({
    url: workletUrl,
    make: newContext,
    wake: true,
    build: (ac) => this.build(ac),
    resumed: () => this.idle.keep(),
  });
  private node: AudioWorkletNode | null = null;
  private out: MasterOut | null = null;
  private board: BoardDesc | null = null;
  private room: ReverbSpec | null = null;
  private spec: PianoSpec | null = null;
  private db = -30;
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => false, ms: IDLE_MS });
  /** AudioContext が止まったときに呼ぶ（ブラウザや OS が止めたとき。鳴らしていない間に止めたときも） */
  onLost: (() => void) | null = null;
  private synth: Worker | null = null;
  /** Worker を使えないときの、主スレッドのモデル */
  private local: Piano | null = null;
  private seq = 0;
  /** 計算の Worker が壊れた（読み込めないなど）。もう鳴らせない */
  broken = false;
  /** 計算の Worker が壊れたとき */
  onBroken: (() => void) | null = null;
  /** 止めた回数 */
  private gen = 0;
  private readonly waits = new Map<number, (v: StringView) => void>();

  /** サンプリング周波数（AudioContext を作る前は 48 kHz とみなす） */
  get fs(): number {
    return this.ac?.sampleRate ?? 48000;
  }

  /** AudioContext を止める（次に鳴らすときに動かし直す） */
  suspend(): void {
    this.idle.stop();
    void this.ac?.suspend();
  }

  /** AudioContext の時刻 [s]（作る前・止めている間は null） */
  now(): number | null {
    return this.ac?.state === 'running' ? this.ac.currentTime : null;
  }

  private get ac(): AudioContext | null {
    return this.wk.ac;
  }

  /** 使える状態にする。鳴らせなければ false */
  async ready(): Promise<boolean> {
    return (await this.wk.ready()) && !this.broken;
  }

  /** ワークレットを読み込んだあとに、音の経路を作る */
  private build(ac: AudioContext): boolean {
    const node = new AudioWorkletNode(ac, 'piano-model', { numberOfInputs: 0, outputChannelCount: [2] });
    /* 音量とリミッタ（ff の和音で割れないように） */
    this.out = new MasterOut(ac, node, this.db, TRIM);
    this.node = node;
    /* ready() を通さずに動き直ることもある（指を離したときの resume など）ので、そのときも数え直す */
    ac.addEventListener('statechange', () => {
      if (ac.state === 'running') this.idle.keep();
      else this.onLost?.();
    });
    if (this.board) this.post({ type: 'board', d: this.board });
    if (this.room) this.post({ type: 'room', r: this.room });
    this.startSynth();
    return true;
  }

  /** 計算用の Worker を作り、AudioWorklet とつなぐ */
  private startSynth(): void {
    const node = this.node;
    if (!node) return;
    try {
      const w = new Worker(new URL('./synth.ts', import.meta.url), { type: 'module' }),
        ch = new MessageChannel();
      node.port.postMessage({ type: 'port', port: ch.port1 } satisfies PnMsg, [ch.port1]);
      w.postMessage({ type: 'port', port: ch.port2 } satisfies SynthIn, [ch.port2]);
      w.onmessage = (e: MessageEvent<SynthOut>) => {
        const f = this.waits.get(e.data.id);
        this.waits.delete(e.data.id);
        f?.(e.data.view);
      };
      w.onerror = () => {
        this.broken = true;
        this.onBroken?.();
      };
      this.synth = w;
    } catch {
      this.synth = null;
    }
    if (this.spec) this.setSpec(this.spec);
  }

  private post(m: PnMsg, tr?: Transferable[]): void {
    this.node?.port.postMessage(m, tr ?? []);
  }

  /** ピアノの設定を送る（打鍵のモデルを作り直す） */
  setSpec(spec: PianoSpec): void {
    this.spec = spec;
    if (!this.node) return;
    if (this.synth) this.synth.postMessage({ type: 'spec', spec, fs: this.fs } satisfies SynthIn);
    else this.local = makePiano(spec, this.fs);
  }

  setBoard(d: BoardDesc): void {
    this.board = d;
    this.post({ type: 'board', d });
  }

  setRoom(r: ReverbSpec): void {
    this.room = { ...r, low: roomLow(r) };
    this.post({ type: 'room', r: this.room });
  }

  /**
   * 鍵 key を速さ v [m/s] で打つ（at は AudioContext の時刻。0 ならすぐ）。free は鍵ごとに
   * ダンパーが上がっているか。弦の振動の表示に使う成分を返す
   */
  strike(key: number, v: number, soft: boolean, thump: number, free: Uint8Array, at = 0): Promise<StringView> {
    this.idle.keep();
    const id = ++this.seq,
      m: Extract<SynthIn, { type: 'strike' }> = { type: 'strike', id, key, v, soft, thump, free, at, gen: this.gen };
    if (this.synth) {
      this.synth.postMessage(m);
      return new Promise((res) => this.waits.set(id, res));
    }
    if (!this.local) return Promise.reject(new Error('no model'));
    const s = strikeKey(this.local, { key, v, soft, free: (k) => free[k - KEY_LO] === 1, thump }, this.fs),
      p = s.msg;
    this.post({ type: 'strike', at, p, gen: this.gen }, [
      p.w.buffer,
      p.s.buffer,
      p.fr.buffer,
      p.fi.buffer,
      p.own.buffer,
      p.sd.buffer,
      p.att.buffer,
    ]);
    return Promise.resolve(s.view);
  }

  /** 鍵を離す */
  release(key: number, at = 0): void {
    this.post({ type: 'release', at, key });
  }

  /** 押しているすべての鍵とペダルを離す（予約した打鍵はそのまま） */
  releaseAll(at = 0): void {
    this.post({ type: 'releaseAll', at });
  }

  pedal(on: boolean, at = 0): void {
    this.post({ type: 'pedal', at, on });
  }

  /** 一時停止: 予定を消して、押しているすべての鍵とペダルを離す（ダンパーが下り、鳴っている音は自然に減衰する） */
  pause(): void {
    this.post({ type: 'cancel', gen: ++this.gen });
    this.releaseAll();
  }

  /** 予定を消して、すべての音を止める */
  stop(tau = 0.08): void {
    this.post({ type: 'stop', tau, gen: ++this.gen });
  }

  vol(db: number): void {
    this.db = db;
    this.out?.vol(db);
  }
}
