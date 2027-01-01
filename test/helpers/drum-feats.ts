/** ドラムセットの波形の特徴を測る */
import { RATE, transform } from '../../src/tools/drum-kit/syn/fourier';

export interface Feats {
  /** 長さ [s]・最大 [dBFS] */
  len: number;
  peak: number;
  /** はじめの 0.34 秒の重心（周波数の対数で平均）と、一番強い高さ [Hz] */
  mid: number;
  top: number;
}
export function feats(x: Float32Array): Feats {
  const N = 16384,
    re = new Float64Array(N),
    im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = (x[i] ?? 0) * (0.5 + 0.5 * Math.cos((Math.PI * i) / N));
  transform(re, im);
  let sum = 0,
    log = 0,
    best = 0,
    top = 0;
  for (let i = 7; i < N / 2; i++) {
    const e = re[i] ** 2 + im[i] ** 2,
      f = (i * RATE) / N;
    sum += e;
    log += e * Math.log(f);
    if (e > best) {
      best = e;
      top = f;
    }
  }
  const peak = x.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
  return { len: x.length / RATE, peak: 20 * Math.log10(peak), mid: Math.exp(log / sum), top };
}
