/** 3 次元のベクトルの計算 */
export type V = [number, number, number];

/** a + b × k */
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: V): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V): V => mul(a, 1 / (len(a) || 1));
export const mix = (a: V, b: V, k: number): V => add(mul(a, 1 - k), b, k);

/** x が a から b へ進む間に、0 から 1 へなめらかに移る */
export const smooth = (x: number, a: number, b: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 縮尺のように桁で変わる値を、対数で見て smooth にする */
export const smoothLog = (x: number, a: number, b: number): number => smooth(Math.log(x), Math.log(a), Math.log(b));
