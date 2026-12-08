/**
 * ギターの音を Web Audio API で鳴らす: AudioWorklet（worklet.ts、ステレオと残響）→ 音量 → 出力。
 * AudioContext は弦を弾いた操作の中で作る（自動再生の制限）。鳴らしていない間は止めて CPU を休ませる
 */

import type { BodyDesc, PluckMsg } from '@lib/acoustics/guitar/engine';
import type { GtMsg } from '@lib/acoustics/guitar/worklet';
import workletUrl from '@lib/acoustics/guitar/worklet.ts?worker&url';
import { wakeOnRelease } from '@lib/audio/gesture';
import type { ReverbSpec } from '@lib/audio/reverb';

type Ctor = typeof AudioContext;
const AC: Ctor | undefined =
  globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;

/** 最後の音から止めるまでの時間 [ms] */
const IDLE_MS = 30000;

export class GuitarAudio {
  private ac: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private master: GainNode | null = null;
  private loading: Promise<boolean> | null = null;
  private body: BodyDesc | null = null;
  private room: ReverbSpec | null = null;
  private db = -30;
  private idle: ReturnType<typeof setTimeout> | undefined;
  /** AudioContext が止まったときに呼ぶ（ブラウザや OS が止めたとき。鳴らしていない間に止めたときも） */
  onLost: (() => void) | null = null;
  /** 撥弦の番号 */
  private seq = 0;

  /** サンプリング周波数（AudioContext を作る前は 48 kHz とみなす） */
  get fs(): number {
    return this.ac?.sampleRate ?? 48000;
  }

  /** AudioContext を止める（次に鳴らすときに動かし直す） */
  suspend(): void {
    void this.ac?.suspend();
  }

  /** AudioContext の時刻 [s]（作る前・止めている間は null） */
  now(): number | null {
    return this.ac?.state === 'running' ? this.ac.currentTime : null;
  }

  /** 使える状態にする。鳴らせなければ false */
  async ready(): Promise<boolean> {
    if (!AC) return false;
    const ac = this.ac ?? new AC({ latencyHint: 'interactive' });
    this.ac = ac;
    /* iPhone の Safari は、押した操作の中で最初の await より前に resume しないと音を出さない */
    void ac.resume().catch(() => undefined);
    wakeOnRelease(ac);
    this.loading ??= ac.audioWorklet
      .addModule(workletUrl)
      .then(() => {
        const node = new AudioWorkletNode(ac, 'guitar-model', { numberOfInputs: 0, outputChannelCount: [2] }),
          master = ac.createGain();
        master.gain.value = 10 ** (this.db / 20);
        node.connect(master).connect(ac.destination);
        this.node = node;
        this.master = master;
        ac.addEventListener('statechange', () => {
          if (ac.state !== 'running') this.onLost?.();
        });
        if (this.body) this.post({ type: 'body', d: this.body });
        if (this.room) this.post({ type: 'room', r: this.room });
        return true;
      })
      .catch(() => false);
    if (!(await this.loading)) return false;
    try {
      await ac.resume();
    } catch {
      /* 再生できない環境 */
    }
    this.keep();
    return ac.state === 'running';
  }

  /** しばらく鳴らさなければ止める */
  private keep(): void {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => void this.ac?.suspend(), IDLE_MS);
  }

  private post(m: GtMsg, tr?: Transferable[]): void {
    this.node?.port.postMessage(m, tr ?? []);
  }

  /** 胴を入れ替える */
  setBody(d: BodyDesc): void {
    this.body = d;
    this.post({ type: 'body', d });
  }

  /** 部屋の残響を入れ替える */
  setRoom(r: ReverbSpec): void {
    this.room = r;
    this.post({ type: 'room', r });
  }

  /** 弦を弾く（at は AudioContext の時刻。0 ならすぐ。pan は定位で、−1 が左、1 が右）。撥弦の番号を返す */
  pluck(p: PluckMsg, at = 0, pan = 0): number {
    this.keep();
    const id = ++this.seq;
    this.post({ type: 'pluck', at, p, pan, id });
    return id;
  }

  /** 弦 si の指を離す。id を渡すと、その撥弦だけを止める（0 なら弦の音をすべて） */
  damp(si: number, at = 0, id = 0, tau = 0.06): void {
    this.post({ type: 'damp', at, si, tau, id });
  }

  /** 弦 si の音の高さを、左手で動かした比 r にする（すぐ。1 で戻す） */
  bend(si: number, r: number): void {
    this.post({ type: 'bend', at: 0, si, r });
  }

  noise(si: number, buf: Float32Array, at = 0, pan = 0): void {
    this.post({ type: 'noise', at, si, buf, pan }, [buf.buffer]);
  }

  /** 一時停止: 予定（指を離す予定も）を消す。鳴っている弦は自然に減衰する */
  pause(): void {
    this.post({ type: 'cancel' });
  }

  /** 予定を消して、すべての弦を止める */
  stop(tau = 0.08): void {
    this.post({ type: 'stop', tau });
  }

  vol(db: number): void {
    this.db = db;
    const { ac, master } = this;
    if (ac && master) master.gain.setTargetAtTime(10 ** (db / 20), ac.currentTime, 0.01);
  }
}
