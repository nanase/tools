/**
 * トランペットの音を Web Audio API で鳴らす: 奏者と楽器と残響（AudioWorklet、worklet.ts）→ 音量 → リミッタ → 出力。
 * AudioContext は吹く操作の中で作る（自動再生の制限）。鳴らしていない間は止めて CPU を休ませる
 */

import { makeContext, WorkletHost } from '@lib/audio/context';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import type { ReverbSpec } from '@lib/audio/reverb';
import type { Manual, PNote } from './player';
import type { Opts, TpMsg, TpOut } from './worklet';
import workletUrl from './worklet.ts?worker&url';

export type Frame = Extract<TpOut, { type: 'frame' }>;

export class TrumpetAudio {
  private readonly wk = new WorkletHost({
    url: workletUrl,
    make: () => makeContext({ latencyHint: 'interactive' }),
    wake: true,
    build: (ac) => this.build(ac),
    resumed: () => this.idle.keep(),
  });
  private node: AudioWorkletNode | null = null;
  private out: MasterOut | null = null;
  private db = -28;
  /** しばらく鳴らさなければ止める（吹いている間と曲の間は止めない） */
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => this.blowing || this.inPiece });
  private pts: Float32Array = new Float32Array(0);
  private opts: Opts = { temp: 27, brass: 1, onAxis: true, vib: false, noise: 0.01, slides: true };
  private room: ReverbSpec | null = null;
  private scopeOn = false;
  private blowing = false;
  private inPiece = false;
  onFrame: ((f: Frame) => void) | null = null;
  onWave: ((y: Float32Array, fs: number) => void) | null = null;
  onDone: (() => void) | null = null;
  /** AudioContext が止まったときに呼ぶ（ブラウザや OS が止めたとき。鳴らしていない間に止めたときも） */
  onLost: (() => void) | null = null;

  /** AudioContext を止める（次に鳴らすときに動かし直す） */
  suspend(): void {
    this.idle.stop();
    void this.ac?.suspend();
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
    const node = new AudioWorkletNode(ac, 'trumpet-model', { numberOfInputs: 0, outputChannelCount: [2] });
    this.out = new MasterOut(ac, node, this.db);
    node.port.onmessage = (e: MessageEvent<TpOut>) => {
      const m = e.data;
      if (m.type === 'frame') this.onFrame?.(m);
      else if (m.type === 'wave') this.onWave?.(m.y, m.fs);
      else {
        this.inPiece = false;
        this.onDone?.();
      }
    };
    this.node = node;
    /* ready() を通さずに動き直ることもある（指を離したときの resume など）ので、そのときも数え直す */
    ac.addEventListener('statechange', () => {
      if (ac.state === 'running') this.idle.keep();
      else this.onLost?.();
    });
    this.post({ type: 'init', pts: this.pts, opts: this.opts });
    if (this.room) this.post({ type: 'room', r: this.room });
    this.post({ type: 'scope', on: this.scopeOn });
    return true;
  }

  private post(m: TpMsg): void {
    this.node?.port.postMessage(m);
  }

  /** 図が管の中の圧力を読む点（要素, 位置 の対） */
  setPoints(pts: Float32Array): void {
    this.pts = pts;
    if (this.node) this.post({ type: 'init', pts, opts: this.opts });
  }

  setOpts(o: Partial<Opts>): void {
    this.opts = { ...this.opts, ...o };
    this.post({ type: 'opts', opts: o });
  }

  setRoom(r: ReverbSpec): void {
    this.room = r;
    this.post({ type: 'room', r });
  }

  /** 音の波形の表示に、直前の音を送ってもらうか */
  scope(on: boolean): void {
    this.scopeOn = on;
    this.post({ type: 'scope', on });
  }

  /** 手で吹く入力（null で手を離す）。吹き始めたときだけ曲をやめる */
  manual(m: Manual | null): void {
    this.idle.keep();
    this.blowing = !!m?.blow;
    if (m?.blow) this.inPiece = false;
    this.post({ type: 'manual', m });
  }

  /** 曲を始める（from [s] から） */
  playPiece(notes: PNote[], from: number): void {
    this.idle.keep();
    this.inPiece = true;
    this.post({ type: 'piece', notes, from });
  }

  stopPiece(): void {
    this.inPiece = false;
    this.post({ type: 'stopPiece' });
  }

  /** すべて止める */
  mute(): void {
    this.inPiece = false;
    this.blowing = false;
    this.post({ type: 'mute' });
  }

  vol(db: number): void {
    this.db = db;
    this.out?.vol(db);
  }
}
