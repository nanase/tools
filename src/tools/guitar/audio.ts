/**
 * ギターの音を Web Audio API で鳴らす: AudioWorklet（worklet.ts、ステレオと残響）→ 音量 → 出力。
 * AudioContext は弦を弾いた操作の中で作る（自動再生の制限）。鳴らしていない間は止めて CPU を休ませる
 */

import type { BodyDesc, PluckMsg } from '@lib/acoustics/guitar/engine';
import type { GtMsg } from '@lib/acoustics/guitar/worklet';
import workletUrl from '@lib/acoustics/guitar/worklet.ts?worker&url';
import { makeContext, WorkletHost } from '@lib/audio/context';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import type { ReverbSpec } from '@lib/audio/reverb';
import { dbToAmp } from '@lib/num/db';

export class GuitarAudio {
  private readonly wk = new WorkletHost({
    url: workletUrl,
    make: () => makeContext({ latencyHint: 'interactive' }),
    wake: true,
    build: (ac) => this.build(ac),
    resumed: () => this.idle.keep(),
  });
  private node: AudioWorkletNode | null = null;
  private master: GainNode | null = null;
  private body: BodyDesc | null = null;
  private room: ReverbSpec | null = null;
  private db = -30;
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => false });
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
  ready(): Promise<boolean> {
    return this.wk.ready();
  }

  /** ワークレットを読み込んだあとに、音の経路を作る */
  private build(ac: AudioContext): boolean {
    /* 音量だけ（リミッタは入れない）。lib/audio/master-out.ts の MasterOut はリミッタを必ず入れ、音が変わるので使わない */
    const node = new AudioWorkletNode(ac, 'guitar-model', { numberOfInputs: 0, outputChannelCount: [2] }),
      master = ac.createGain();
    master.gain.value = dbToAmp(this.db);
    node.connect(master).connect(ac.destination);
    this.node = node;
    this.master = master;
    /* ready() を通さずに動き直ることもある（指を離したときの resume など）ので、そのときも数え直す */
    ac.addEventListener('statechange', () => {
      if (ac.state === 'running') this.idle.keep();
      else this.onLost?.();
    });
    if (this.body) this.post({ type: 'body', d: this.body });
    if (this.room) this.post({ type: 'room', r: this.room });
    return true;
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
    this.idle.keep();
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
    if (ac && master) master.gain.setTargetAtTime(dbToAmp(db), ac.currentTime, 0.01);
  }
}
