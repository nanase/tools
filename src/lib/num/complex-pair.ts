/**
 * 複素数の組 [re, im]（DOM に依存しない）。{re, im} は complex.ts。
 * 戻り値は毎回新しい組で、引数は読むだけ（readonly の組も渡せる）。除算は教科書の式のまま
 */
export type Pair = readonly [number, number];

export const cadd = (a: Pair, b: Pair): [number, number] => [a[0] + b[0], a[1] + b[1]];
export const csub = (a: Pair, b: Pair): [number, number] => [a[0] - b[0], a[1] - b[1]];
export const cmul = (a: Pair, b: Pair): [number, number] => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
export const cdiv = (a: Pair, b: Pair): [number, number] => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
export const cscl = (a: Pair, k: number): [number, number] => [a[0] * k, a[1] * k];
export const cabs = (a: Pair): number => Math.hypot(a[0], a[1]);
export const cexp = (a: Pair): [number, number] => {
  const e = Math.exp(a[0]);
  return [e * Math.cos(a[1]), e * Math.sin(a[1])];
};
