/** グラフの軸。n と常用対数のステップの数を、図の中の 0〜1 の位置に直す */

export interface View {
  /** 横軸の右端の n */
  span: number;
  /** 縦軸の上端（常用対数） */
  top: number;
  /** 0 なら等間隔、1 なら対数。切り替えの間は中間の値になる */
  log: number;
}
const mix = (a: number, b: number, k: number): number => (k === 0 ? a : k === 1 ? b : a + (b - a) * k);

export const xOf = (v: View, n: number): number =>
  mix(n / v.span, Math.log10(Math.max(n, 1)) / Math.log10(v.span), v.log);
/** 横の位置 u から n を求める。1 より小さい n は 1 にする */
export function nAt(v: View, u: number): number {
  if (v.log === 0) return Math.max(1, u * v.span);
  if (v.log === 1) return v.span ** u;
  let a = 1,
    b = v.span;
  for (let i = 0; i < 22; i++) {
    const m = (a + b) / 2;
    if (xOf(v, m) < u) a = m;
    else b = m;
  }
  return a;
}
/** 高さ。1 を超えたら図の外 */
export const yOf = (v: View, L: number): number =>
  L === -Infinity ? 0 : mix(10 ** Math.min(L - v.top, 3), Math.max(0, Math.min(L, 1e4) / v.top), v.log);

/** 縦軸の上端。選んだ式の右端の値 L（空きがあれば NaN）が収まる高さにする */
export function topFor(L: number, span: number, log: boolean): number {
  const x = Math.log10(span);
  if (log) return Math.max(6, Math.ceil(3 * x), Number.isNaN(L) ? 0 : Math.min(24, L));
  /* 指数や階乗を選んだときは、右端でなく途中で突き抜ける高さに抑える */
  return Math.min(Math.max(Number.isNaN(L) ? x : L, 1), 2.2 * x + 1.2);
}

/** 目盛りの間隔を 1・2・5 の並びに切り上げる */
export const nice = (v: number): number => {
  const e = 10 ** Math.floor(Math.log10(v)),
    m = v / e;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e;
};
/** 目盛りの数。指数は「10^6」の形で返す */
export const tick = (v: number): string => {
  if (v < 1e5) return v.toLocaleString('en-US');
  if (v < 1e8) return `${Number((v / 1e4).toPrecision(3)).toLocaleString('en-US')}万`;
  const e = Math.floor(Math.log10(v) + 1e-9),
    m = Number((v / 10 ** e).toPrecision(2));
  return `${m === 1 ? '' : `${m}×`}10^${e}`;
};
