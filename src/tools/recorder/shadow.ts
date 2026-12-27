/** 画面のための、音を出さない笛。コマごとに少しずつ進めて、鳴っている高さと振れ幅を読む */
import { Flute, kickOf } from './flute';
import type { Tone } from './tone';

const FS = 48000;
export class Shadow {
  private readonly fl = new Flute(FS);
  private t: Tone | null = null;
  private p = 0;
  /** 窓の空気の速さが負から正へ変わった時刻 [サンプル] */
  private c: number[] = [];
  private n = 0;
  private last = 0;
  /** 鳴っている高さ [Hz]（鳴っていなければ 0） */
  f = 0;
  /** 窓の空気の速さの振れ幅 [m/s] */
  a = 0;
  set(t: Tone, p: number): void {
    if (this.t !== t) {
      this.fl.setModes(t.modes);
      this.c = [];
    }
    this.t = t;
    this.p = p;
  }
  /** 舌で鳴らし直す。狙った共鳴の揺れから始める。k は、ちょうどの息に対する比 */
  start(t: Tone, k = 1): void {
    this.fl.setModes(t.modes);
    this.fl.seed(t.modes, t.f, kickOf(k));
    this.t = t;
    this.c = [];
  }
  /** s 秒ぶん進める */
  run(s: number): void {
    const n = Math.round(s * FS);
    let pk = 0;
    if (this.p < 1) {
      this.a *= 0.8;
      if (this.a < 0.02) {
        this.fl.reset();
        this.f = this.a = 0;
      }
      return;
    }
    for (let i = 0; i < n; i++) {
      this.fl.step(this.p);
      const v = this.fl.v;
      if (this.last <= 0 && v > 0) this.c.push(this.n - v / (v - this.last));
      this.last = v;
      this.n++;
      if (i > n / 2) pk = Math.max(pk, Math.abs(v));
    }
    while (this.c.length > 14) this.c.shift();
    while (this.c.length && this.n - this.c[0] > FS * 0.05) this.c.shift();
    this.a += (pk - this.a) * 0.4;
    this.f =
      this.c.length > 3 && this.a > 0.15 ? ((this.c.length - 1) * FS) / (this.c[this.c.length - 1] - this.c[0]) : 0;
  }
}
