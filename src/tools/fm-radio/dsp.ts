/** 送受信の計算で使う部品（低域通過フィルタ・19 kHz のくぼみ・正規乱数の表）。DOM に依存しない */
import { lcgNrStep } from '@lib/num/rng';

export const TAU = 2 * Math.PI;

/** 第 1 種の変形ベッセル関数 I0（級数 30 項） */
function besselI0(x: number): number {
  let sum = 1,
    term = 1;
  for (let k = 1; k < 30; k++) {
    term *= (x / (2 * k)) ** 2;
    sum += term;
  }
  return sum;
}

/** カイザー窓の低域通過 FIR（係数の和は 1）。fc は遮断周波数 / 標本化周波数、att は阻止域の減衰 [dB]（21 より大きい値） */
export function lowpass(taps: number, fc: number, att: number): Float32Array<ArrayBuffer> {
  const beta = att > 50 ? 0.1102 * (att - 8.7) : 0.5842 * (att - 21) ** 0.4 + 0.07886 * (att - 21);
  const h = new Float32Array(taps),
    mid = (taps - 1) / 2;
  let sum = 0;
  for (let i = 0; i < taps; i++) {
    const t = i - mid,
      w = besselI0(beta * Math.sqrt(Math.max(0, 1 - (t / mid) ** 2))) / besselI0(beta);
    h[i] = (Math.abs(t) < 1e-9 ? 2 * fc : Math.sin(TAU * fc * t) / (Math.PI * t)) * w;
    sum += h[i];
  }
  for (let i = 0; i < taps; i++) h[i] /= sum;
  return h;
}

/** 1 標本ずつ入れる FIR。履歴を 2 つ並べて持ち、折り返しの判定を内側のループから外す */
export class Fir {
  private readonly z: Float32Array;
  private at = 0;

  constructor(private readonly h: Float32Array) {
    this.z = new Float32Array(2 * h.length);
  }

  step(x: number): number {
    const { h, z } = this,
      n = h.length;
    let p = this.at,
      sum = 0;
    z[p] = x;
    z[p + n] = x;
    p++;
    for (let i = 0; i < n; i++) sum += h[i] * z[p + i];
    this.at = p === n ? 0 : p;
    return sum;
  }
}

/** 19 kHz のくぼみ。音に漏れたパイロットを消す（直流の利得は 1） */
export class PilotNotch {
  private readonly g: number;
  private readonly b1: number;
  private readonly a1: number;
  private readonly a2: number;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  constructor(fs: number) {
    const w = (TAU * 19000) / fs,
      r = 0.9;
    this.g = (1 - 2 * r * Math.cos(w) + r * r) / (2 - 2 * Math.cos(w));
    this.b1 = -2 * Math.cos(w);
    this.a1 = 2 * r * Math.cos(w);
    this.a2 = r * r;
  }

  step(x: number): number {
    const y = this.g * (x + this.b1 * this.x1 + this.x2) + this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** 標準正規分布の乱数の表の番号を作るビットの面（表は 65536 個） */
export const GAUSS_MASK = 65535;

/** 標準正規分布の乱数の表。1 標本ごとに対数と三角関数を計算しないよう、先に作っておく（Box–Muller） */
export const GAUSS: Float32Array = (() => {
  const t = new Float32Array(GAUSS_MASK + 1);
  let s = 12345;
  const uni = () => {
    s = lcgNrStep(s);
    return (s + 0.5) / 4294967296;
  };
  for (let i = 0; i < t.length; i += 2) {
    const r = Math.sqrt(-2 * Math.log(uni())),
      a = TAU * uni();
    t[i] = r * Math.cos(a);
    t[i + 1] = r * Math.sin(a);
  }
  return t;
})();
