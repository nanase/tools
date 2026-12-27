/**
 * 複素数 {re, im}（DOM に依存しない）。ギター・ピアノのモデル、IIR の設計、水晶の回路で使う。
 * 配列の組 [re, im] は complex-pair.ts。除算は教科書の式のまま（IIR の設計だけ、桁あふれしにくい Smith の方法を別に持つ）
 */

export interface Cx {
  re: number;
  im: number;
}
export const cx = (re: number, im = 0): Cx => ({ re, im });
export const add = (a: Cx, b: Cx): Cx => cx(a.re + b.re, a.im + b.im);
export const sub = (a: Cx, b: Cx): Cx => cx(a.re - b.re, a.im - b.im);
export const mul = (a: Cx, b: Cx): Cx => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
export const div = (a: Cx, b: Cx): Cx => {
  const d = b.re * b.re + b.im * b.im;
  return cx((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
};
export const scl = (a: Cx, k: number): Cx => cx(a.re * k, a.im * k);
export const cabs = (a: Cx): number => Math.hypot(a.re, a.im);
export const cexp = (a: Cx): Cx => {
  const e = Math.exp(a.re);
  return cx(e * Math.cos(a.im), e * Math.sin(a.im));
};
export const C = { cx, add, sub, mul, div, scl, cexp };
