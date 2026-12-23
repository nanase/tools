/** x と y の分布を、乱数を使わずに式から求める */
import { COS, N, onCurve, SIN, sweep } from './curve';
import type { Radius } from './radius';

/** 分布を求める範囲（−RANGE〜RANGE）と、区間の数 */
export const RANGE = 9,
  BINS = 720;
const WIDTH = (2 * RANGE) / BINS,
  HALF = BINS / 2;
/** i 番目の区間の中央 */
export const binAt = (i: number): number => -RANGE + (i + 0.5) * WIDTH;
/** この値より絶対値が大きいものを「遠い値」とする */
export const FAR = 3;

export interface Density {
  /** 区間ごとの確率密度 */
  d: Float64Array;
  /** 遠い値の割合 */
  far: number;
}

/** 曲線の上だけに点がのるとき。辺の上では一様なので、辺ごとに x の区間へ配る */
function onEdge(at: ArrayLike<number>, swept: ArrayLike<number>, end: number): Density {
  const d = new Float64Array(BINS);
  let far = 0;
  for (let i = 0; i < N; i++) {
    const a = at[i] * end,
      b = at[(i + 1) % N] * end,
      m = swept[i + 1] - swept[i],
      lo = (Math.min(a, b) + RANGE) / WIDTH,
      hi = Math.max((Math.max(a, b) + RANGE) / WIDTH, lo + 1e-6);
    if (Math.abs(a + b) > 2 * FAR) far += m;
    for (let k = Math.max(0, Math.floor(lo)); k < Math.min(BINS, hi); k++)
      d[k] += (m * (Math.min(k + 1, hi) - Math.max(k, lo))) / (hi - lo) / WIDTH;
  }
  return { d, far };
}

/** 半径の割合は何万回も引くので、細かい表にしておく。0 の近くほど細かくする */
function tabulate(radius: Radius): (r: number) => number {
  const M = 1500,
    FINE = 40,
    top = Math.min(radius.end, 400),
    scale = M / Math.log(1 + top * FINE),
    t = Float64Array.from({ length: M + 2 }, (_, i) => radius.within(i >= M ? top : (Math.exp(i / scale) - 1) / FINE));
  return (r) => {
    if (r >= top) return radius.within(r);
    const q = Math.log(1 + r * FINE) * scale,
      i = Math.floor(q);
    return t[i] + (t[i + 1] - t[i]) * (q - i);
  };
}

/** x（axis = 0）か y（axis = 1）の分布 */
export function density(rho: ArrayLike<number>, radius: Radius, axis: 0 | 1): Density {
  const swept = new Float64Array(N + 1),
    dir = axis ? SIN : COS,
    at = Float64Array.from({ length: N }, (_, i) => rho[i] * dir[i]);
  sweep(rho, swept);
  if (radius.edge) return onEdge(at, swept, radius.end);
  const within = tabulate(radius),
    /** 区間の境目までの累計 */
    cum = new Float64Array(BINS + 1),
    finite = Number.isFinite(radius.end),
    /* 縁に点が集まる分布では、縁の段差が区間より細かくなるように辺を分ける */
    fine = finite && radius.height(radius.end * 0.965) > 1.5 * radius.height(0) ? 6 : 1.5,
    STRIDE = 2;
  let far = 0;
  for (let i = 0; i < N; i += STRIDE) {
    const c0 = at[i],
      c1 = at[(i + STRIDE) % N],
      span = Math.abs(c1 - c0),
      parts = finite
        ? Math.min(40, Math.max(1, Math.ceil((span * radius.end * fine) / WIDTH)))
        : Math.min(6, Math.max(1, Math.ceil((span * 1.5) / WIDTH))),
      m = (swept[i + STRIDE] - swept[i]) / parts;
    for (let q = 0; q < parts; q++) {
      /* 曲線の上の点の x 座標。これに半径を掛けたものが x になる */
      const c = c0 + ((c1 - c0) * (q + 0.5)) / parts,
        size = Math.abs(c);
      if (size < 1e-9) {
        for (let k = HALF; k <= BINS; k++) cum[k] += m;
        continue;
      }
      far += m * (1 - within(FAR / size));
      const end = finite ? size * radius.end : Number.POSITIVE_INFINITY;
      for (let k = HALF; k <= BINS; k++) {
        const x = (k - HALF) * WIDTH,
          v = x >= end ? m : m * within(x / size);
        if (c > 0) cum[k] += v;
        else {
          cum[BINS - k] += m - v;
          if (k > HALF) cum[k] += m;
        }
      }
    }
  }
  return { d: Float64Array.from({ length: BINS }, (_, k) => (cum[k + 1] - cum[k]) / WIDTH), far };
}

/** 遠い値の割合だけを粗く求める（地図の色に使う）。samples は曲線を分ける数 */
export function farShare(rho: ArrayLike<number>, radius: Radius, samples = 96): number {
  const swept = new Float64Array(N + 1);
  sweep(rho, swept);
  let s = 0;
  for (let i = 0; i < samples; i++) {
    const size = Math.abs(onCurve(rho, swept, (i + 0.5) / samples)[0]);
    s += 1 - (size > 1e-9 ? radius.within(FAR / size) : 1);
  }
  return s / samples;
}
