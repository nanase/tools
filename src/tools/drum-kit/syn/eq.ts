/** 楽器ごとの音色の補正: 節の値 [dB] を結ぶ周波数特性をかける */
import { minPhase, multiply, transform } from './fourier';

/** 節の周波数 [Hz]。太鼓は 8 点、シンバルは 12 点 */
const DRUM = [50, 110, 240, 550, 1200, 2700, 6000, 13000].map(Math.log2);
const PLATE = [60, 150, 320, 650, 1100, 1800, 2800, 4200, 6200, 9000, 13000, 17500].map(Math.log2);

/** 周波数 f での値 [dB]。下の端の外は 6 dB/oct で下げ、上の端の外は最後の傾きのまま下げる */
function level(eq: readonly number[], f: number): number {
  const lk = eq.length === PLATE.length ? PLATE : DRUM,
    l = Math.log2(Math.max(20, f)),
    n = lk.length - 1;
  if (l <= lk[0]) return eq[0] - (lk[0] - l) * 6;
  for (let k = 1; k <= n; k++)
    if (l <= lk[k]) return eq[k - 1] + ((eq[k] - eq[k - 1]) * (l - lk[k - 1])) / (lk[k] - lk[k - 1]);
  return eq[n] + (l - lk[n]) * Math.min(0, (eq[n] - eq[n - 1]) / (lk[n] - lk[n - 1]));
}

export function applyEq(x: Float32Array, eq: readonly number[]): Float32Array {
  const N = 4096,
    M = 8192,
    B = M - N,
    ref = Math.max(...eq.slice(0, 5)),
    hr = new Float64Array(M),
    hi = new Float64Array(M),
    out = new Float32Array(x.length);
  hr.set(minPhase(N, (f) => ((level(eq, f) - ref) * Math.LN10) / 20));
  transform(hr, hi);
  /* 区切って掛け、重ねて足す（overlap-add） */
  for (let o = 0; o < x.length; o += B) {
    const a = new Float64Array(M),
      b = new Float64Array(M);
    a.set(x.subarray(o, o + B));
    transform(a, b);
    multiply(a, b, hr, hi);
    transform(a, b);
    for (let i = 0; i < M && o + i < x.length; i++) out[o + i] += a[i] / M;
  }
  return out;
}
