/** 経路のゆっくりした揺らぎ（フェージング）。DOM に依存しない */
import { xorshift32 } from '@lib/num/rng';
import { TAU } from '@lib/radio/dsp';

/** 揺らぎを足す正弦波の数 */
const WAVES = 8;

/** 揺らぎの形。どの鍵も省ける */
export interface FadeShape {
  /** 揺らぐ成分の電力の割合（0: 揺らがない、1: レイリー） */
  fade?: number;
  /** 揺らぎの最高の速さ [Hz]（周期の逆数の目安） */
  rate?: number;
  /** 揺らがない成分の位相 [rad] */
  ph?: number;
  /** 平均の振幅（省くと 1） */
  a?: number;
}

/**
 * 経路の揺らぎ。決まった周波数の 8 本の正弦波の和で、時刻 t の関数として決まる（種が同じなら、いつ計算しても同じ値）
 */
export class Fade {
  /** 正弦波ごとの周波数の比（−1〜1） */
  private readonly freq = new Float64Array(WAVES);
  /** 正弦波ごとの始めの位相 [rad] */
  private readonly phase = new Float64Array(WAVES);

  constructor(seed: number) {
    const r = xorshift32(seed);
    for (let n = 0; n < WAVES; n++) {
      this.freq[n] = Math.cos((TAU * (n + r())) / WAVES);
      this.phase[n] = TAU * r();
    }
  }

  /** 時刻 t [s] の複素の利得を out[0]（実部）・out[1]（虚部）に書く */
  at(t: number, c: FadeShape, out: Float64Array | number[]): void {
    const d = Math.sqrt(Math.min(1, Math.max(0, c.fade || 0))),
      s = Math.sqrt(1 - d * d),
      ph = c.ph || 0,
      rate = c.rate || 0,
      a = c.a === undefined ? 1 : c.a;
    let re = s * Math.cos(ph),
      im = s * Math.sin(ph);
    if (d > 0) {
      let sr = 0,
        si = 0;
      for (let n = 0; n < WAVES; n++) {
        const w = TAU * rate * this.freq[n] * t + this.phase[n];
        sr += Math.cos(w);
        si += Math.sin(w);
      }
      re += (d * sr) / Math.SQRT2 / 2;
      im += (d * si) / Math.SQRT2 / 2;
    }
    out[0] = a * re;
    out[1] = a * im;
  }
}
