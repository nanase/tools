/** ラジオの送受信の計算で使う部品（カイザー窓の低域通過フィルタ・正規乱数の表）。FM ラジオと AM ラジオで使う。DOM に依存しない */
import { lcgNrStep } from '@lib/num/rng';

export const TAU = 2 * Math.PI;

/** 第 1 種の変形ベッセル関数 I0（級数 30 項） */
export function besselI0(x: number): number {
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

/** 標準正規分布の乱数の表の番号を作るビットの面（表は 65536 個） */
export const GAUSS_MASK = 65535;

/** 標準正規分布の乱数の表。1 サンプルごとに対数と三角関数を計算しないよう、先に作っておく（Box–Muller） */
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
