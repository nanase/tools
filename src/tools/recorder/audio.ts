/**
 * リコーダーの音を Web Audio API で鳴らす: AudioWorklet（worklet.ts）→ 音量 → リミッタ → 出力。
 * 残響のない音は AnalyserNode へも送り、波形の表示に使う。
 * AudioContext は鳴らす操作の中で作る（自動再生の制限）。鳴らしていない間は止めて CPU を休ませる
 */
import { makeContext, WorkletHost } from '@lib/audio/context';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import type { ReverbSpec } from '@lib/audio/reverb';
import type { Tone } from './tone';
import type { Ev, Msg, Out } from './worklet';
import workletUrl from './worklet.ts?worker&url';

export class RecorderAudio {
  private readonly wk = new WorkletHost({
    url: workletUrl,
    make: () => makeContext({ latencyHint: 'interactive' }),
    wake: true,
    build: (ac) => this.build(ac),
    resumed: () => this.idle.keep(),
  });
  private readonly idle = new IdleSuspend({ ac: () => this.wk.ac, busy: () => this.blowing || this.song !== null });
  private node: AudioWorkletNode | null = null;
  private out: MasterOut | null = null;
  private an: AnalyserNode | null = null;
  private readonly buf = new Float32Array(4096);
  private room: ReverbSpec | null = null;
  private db = 0;
  private k = 1;
  private blowing = false;
  /** 演奏中の曲の番号（演奏していなければ null）。番号の違うメッセージは、前の曲のものなので捨てる */
  private song: number | null = null;
  private seq = 0;
  /** 吹く・止めるを頼んだ回数。音の準備を待つ間に次を頼まれたら、前のものは鳴らさない */
  private turn = 0;
  /** 曲の進みが届いたとき（鳴らしているイベントの番号と、始めてからの時間 [s]） */
  onProgress: ((i: number, t: number) => void) | null = null;
  onEnd: (() => void) | null = null;
  /** AudioContext が止まったとき */
  onLost: (() => void) | null = null;

  /** 使える状態にする。鳴らせなければ false */
  ready(): Promise<boolean> {
    return this.wk.ready();
  }
  /** AudioContext を止める（次に鳴らすときに動かし直す） */
  suspend(): void {
    this.idle.stop();
    void this.wk.ac?.suspend();
  }
  private build(ac: AudioContext): boolean {
    const node = new AudioWorkletNode(ac, 'recorder-model', {
      numberOfInputs: 0,
      numberOfOutputs: 2,
      outputChannelCount: [2, 1],
    });
    const an = ac.createAnalyser();
    an.fftSize = this.buf.length;
    node.connect(an, 1);
    this.an = an;
    this.out = new MasterOut(ac, node, this.db);
    node.port.onmessage = (e: MessageEvent<Out>) => {
      const m = e.data;
      if (m.id !== this.song) return;
      if (m.end) {
        this.song = null;
        this.onEnd?.();
      } else this.onProgress?.(m.i, m.t);
    };
    this.node = node;
    /* ready() を通さずに動き直ることもある（指を離したときの resume など）ので、そのときも数え直す */
    ac.addEventListener('statechange', () => {
      if (ac.state === 'running') this.idle.keep();
      else this.onLost?.();
    });
    this.post({ type: 'strength', k: this.k });
    if (this.room) this.post({ type: 'room', r: this.room });
    return true;
  }
  private post(m: Msg): void {
    this.node?.port.postMessage(m);
  }
  /** 吹く・吹き替える。tongue なら舌で息を切って鳴らし直す。鳴らせなければ false */
  async blow(t: Tone, p: number, tongue: boolean): Promise<boolean> {
    const turn = ++this.turn,
      first = !this.blowing;
    this.song = null;
    this.blowing = true;
    const ok = await this.wk.ready();
    if (turn !== this.turn) return true;
    if (ok) this.post({ type: 'blow', modes: t.modes, f: t.f, p, k: p / t.p, tongue: tongue || first });
    else this.blowing = false;
    return ok;
  }
  /** 息を止める（曲もやめる） */
  stop(): void {
    this.turn++;
    this.blowing = false;
    this.song = null;
    this.idle.keep();
    this.post({ type: 'stop' });
  }
  /** 曲を始める（ready() のあとに呼ぶ） */
  play(ev: Ev[]): void {
    this.turn++;
    this.blowing = false;
    this.song = ++this.seq;
    this.idle.keep();
    this.post({ type: 'song', id: this.song, ev });
  }
  /** 曲の息に掛ける倍率 */
  strength(k: number): void {
    this.k = k;
    this.post({ type: 'strength', k });
  }
  /** 部屋の残響 */
  setRoom(r: ReverbSpec): void {
    this.room = r;
    this.post({ type: 'room', r });
  }
  /** 直前の音の波形（残響なし）と標本化周波数。音が動いていなければ null */
  wave(): { x: Float32Array; fs: number } | null {
    const { an, buf } = this,
      ac = this.wk.ac;
    if (!an || ac?.state !== 'running') return null;
    an.getFloatTimeDomainData(buf);
    return { x: buf, fs: ac.sampleRate };
  }
  /** 音量 [dB] */
  vol(db: number): void {
    this.db = db;
    this.out?.vol(db);
  }
}
