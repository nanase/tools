/** 映像の時刻。進める・止める・動かす、を持ち、音の時刻に合わせる（DOM に依存しない） */
import { clamp } from '@lib/num/clamp';

/** 時刻に合わせて音を鳴らすもの（sound.ts の Sound） */
export interface Ear {
  /** live は映像が進んでいるか。音の時刻が映像より何秒進んでいるかを返す */
  tick(t: number, rate: number, live: boolean): number;
}
/** 終わりで止まってから、初めへ戻るまで [s] */
const REST = 1.2;
/** 映像を音の時刻へ寄せる速さ [1/s] */
const FOLLOW = 6;

export class Clock {
  /** カーブの入口を 0 とした時刻 [s] と、その範囲 */
  t = 0;
  t0 = 0;
  t1 = 1;
  /** 見る速さ。1 で実際の速さ */
  rate = 1;
  /** 映像の準備ができたか */
  ready = false;
  /** 時刻のバーを押しているか */
  held = false;
  private playing: boolean;
  private hidden = false;
  private from = 0;
  private rest = 0;

  constructor(
    private readonly ear: Ear,
    playing: boolean,
  ) {
    this.playing = playing;
  }

  get on(): boolean {
    return this.playing;
  }
  /** 時刻が進んでいるか。音も、この間だけ鳴らす */
  get live(): boolean {
    return this.playing && this.ready && !this.held && !this.hidden;
  }

  /** 走りの時刻の範囲を替え、from から流す */
  load(t0: number, t1: number, from: number, t = from): void {
    this.t0 = t0;
    this.t1 = t1;
    this.from = Math.max(t0, from);
    this.seek(t);
  }
  seek(t: number): void {
    this.t = clamp(t, this.t0, this.t1);
    this.rest = 0;
  }
  play(on: boolean): void {
    this.playing = on;
    if (on && this.t >= this.t1) this.seek(this.from);
    this.hush();
  }
  /** 図が見えなくなった・見えるようになった */
  hide(hidden: boolean): void {
    this.hidden = hidden;
    this.hush();
  }
  /** 止まったら、次のコマを待たずに音も止める（隠れたページではコマが来ない） */
  private hush(): void {
    if (!this.live) this.ear.tick(this.t, this.rate, false);
  }

  /** 1 コマ進める。時刻が変わったら true */
  step(dt: number): boolean {
    const was = this.t;
    if (this.live) {
      if (this.t < this.t1) this.t = Math.min(this.t1, this.t + dt * this.rate);
      else this.rest += dt;
      if (this.rest > REST) this.seek(this.from);
    }
    const off = this.ear.tick(this.t, this.rate, this.live);
    if (off) this.t = clamp(this.t + off * (1 - Math.exp(-FOLLOW * dt)), this.t0, this.t1);
    return this.t !== was;
  }
}
