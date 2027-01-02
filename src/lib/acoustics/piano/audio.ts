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
import { hitBuffers } from './attack';
import { BoardSound } from './board';
import type { BoardData } from './board-data';
import { standardBoard, variedBoard } from './board-load';
import type { PianoSpec, StringView } from './model';
import { Rig } from './rig';
import { sendSpec } from './send';
import type { SynthIn, SynthOut } from './synth';
import type { PnMsg } from './worklet';
import workletUrl from './worklet.ts?worker&url';

/** 最後の音から止めるまでの時間 [ms] */
const IDLE_MS = 60000;
/** 計算した音圧を、音量 0 dB でのほかのページの音とそろえる倍率 [dB] */
const LEVEL = -4;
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
  private room: ReverbSpec | null = null;
  /** 頼まれているピアノの設定と、その響板の表の読み込み（読み込めなければ false。次に ready() で読み直す） */
  private spec: PianoSpec | null = null;
  private loading: Promise<boolean> | null = null;
  /** 響板を用意できた、今のピアノ */
  private piano: { spec: PianoSpec; board: BoardData } | null = null;
  /** 計算の Worker へ送ってある響板 */
  private sent: BoardData | null = null;
  /**
   * 頼んだピアノの響板を用意できたとき（setSpec のたびに 1 回。続けて頼んだら最後のものだけ）・読み込めなかったとき。
   * 厚さと木材を変えられなかったときは、標準の響板で鳴らし、fell が true になる
   */
  onBoard: ((spec: PianoSpec, board: BoardData, fell: boolean) => void) | null = null;
  onBoardFail: (() => void) | null = null;
  private db = -30;
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => false, ms: IDLE_MS });
  /** AudioContext が止まったときに呼ぶ（ブラウザや OS が止めたとき。鳴らしていない間に止めたときも） */
  onLost: (() => void) | null = null;
  private synth: Worker | null = null;
  /** Worker を使えないときの、主スレッドのピアノ */
  private local: Rig | null = null;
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
    const [on, loaded] = await Promise.all([this.wk.ready(), this.loading ?? this.load()]);
    return on && loaded && !this.broken;
  }

  /** ワークレットを読み込んだあとに、音の経路を作る */
  private build(ac: AudioContext): boolean {
    const node = new AudioWorkletNode(ac, 'piano-model', { numberOfInputs: 0, outputChannelCount: [2] });
    /* 音量とリミッタ（ff の和音で割れないように） */
    this.out = new MasterOut(ac, node, this.db + LEVEL, TRIM);
    this.node = node;
    /* ready() を通さずに動き直ることもある（指を離したときの resume など）ので、そのときも数え直す */
    ac.addEventListener('statechange', () => {
      if (ac.state === 'running') this.idle.keep();
      else this.onLost?.();
    });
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
    this.sent = null;
    this.make();
  }

  private post(m: PnMsg, tr?: Transferable[]): void {
    this.node?.port.postMessage(m, tr ?? []);
  }

  /** ピアノを替える。響板の表を読み込んでから、打鍵のモデルを作り直す */
  setSpec(spec: PianoSpec): void {
    this.spec = spec;
    void this.load();
  }
  private load(): Promise<boolean> {
    const { spec } = this;
    if (!spec) return Promise.resolve(true);
    this.loading = this.prepare(spec).then(
      (p) => {
        /* 用意する間に別のピアノを頼まれたら、そちらに従う */
        if (this.spec !== spec) return this.loading ?? true;
        this.piano = p;
        this.make();
        this.onBoard?.(p.spec, p.board, p.spec !== spec);
        return true;
      },
      () => {
        if (this.spec !== spec) return this.loading ?? false;
        this.loading = null;
        this.onBoardFail?.();
        return false;
      },
    );
    return this.loading;
  }
  /** 響板を用意する。厚さと木材を変えられなければ、標準の響板にする */
  private async prepare(spec: PianoSpec): Promise<{ spec: PianoSpec; board: BoardData }> {
    const { type, board: v } = spec,
      std = await standardBoard(type.v);
    if (!v) return { spec, board: std };
    try {
      return { spec, board: await variedBoard(type.v, v, () => this.spec === spec) };
    } catch {
      return { spec: { ...spec, board: undefined }, board: std };
    }
  }
  /** 響板を用意できた、今のピアノ（用意できるまで null） */
  current(): { spec: PianoSpec; board: BoardData } | null {
    return this.piano;
  }
  /** 今のピアノを、計算の Worker に作らせる */
  private make(): void {
    const { piano: p, fs } = this;
    if (!p || !this.node) return;
    if (this.synth) {
      const board = this.sent === p.board ? undefined : p.board;
      this.synth.postMessage({ type: 'spec', spec: p.spec, board, fs } satisfies SynthIn);
      this.sent = p.board;
    } else {
      this.local = new Rig(p.spec, new BoardSound(p.board, fs), (this.local?.engine.id ?? 0) + 1);
      this.post({ type: 'spec', q: this.local.engine, send: sendSpec(p.board.send, fs) });
    }
  }

  setRoom(r: ReverbSpec): void {
    this.room = r;
    this.post({ type: 'room', r });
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
    const { strike, hit } = this.local.strike(m);
    this.post({ type: 'strike', at, h: hit, id: this.local.engine.id, gen: this.gen, n: id }, hitBuffers(hit));
    return Promise.resolve(strike.view);
  }

  /**
   * 鍵を離す。打ってすぐ離したときは、ダンパーが下りるまで少し待つ（engine.ts）。contact なら、ダンパーが弦に触れた時刻
   * として待たずに止める
   */
  release(key: number, at = 0, contact = false): void {
    this.post({ type: 'release', at, key, n: this.seq, contact });
  }

  /** 押しているすべての鍵とペダルを離す（予約した打鍵はそのまま） */
  releaseAll(at = 0): void {
    this.post({ type: 'releaseAll', at, n: this.seq });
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
    this.out?.vol(db + LEVEL);
  }
}
