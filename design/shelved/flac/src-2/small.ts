/** 図で追う 10 個ほどの値: 予測・残差・ライス符号。式は codec.ts と同じ */
import { FIXED, fold, predict } from './codec';

export interface Item {
  v: number;
  /** 予測と残差。はじめの order 個は null */
  p: number | null;
  r: number | null;
  /** ライス符号。前半の 0 の数、後半の k 桁 */
  q: number;
  low: string;
  /** そのまま書くときの桁 */
  raw: string;
  /** 前の値と同じ、上からの桁数 */
  same: number;
  bits: number;
}
export const bin = (v: number, n: number): string => (n ? (v >>> 0).toString(2).padStart(32, '0').slice(32 - n) : '');
export function build(v: readonly number[], order: number, k: number, depth: number): Item[] {
  const coef = FIXED[order];
  return v.map((x, i) => {
    const raw = bin(x, depth);
    let same = 0;
    if (i) {
      const o = bin(v[i - 1], depth);
      while (same < depth && o[same] === raw[same]) same++;
    }
    if (i < order) return { v: x, p: null, r: null, q: 0, low: '', raw, same, bits: depth };
    const p = predict(v, i, coef, 0),
      u = fold(x - p),
      q = u >> k;
    return { v: x, p, r: x - p, q, low: bin(u, k), raw, same, bits: q + 1 + k };
  });
}
export const total = (a: readonly Item[]): number => a.reduce((s, x) => s + x.bits, 0);
export function bestK(r: readonly number[], max = 14): number {
  let b = 0,
    m = Infinity;
  for (let k = 0; k <= max; k++) {
    const n = r.reduce((s, x) => s + (fold(x) >> k) + 1 + k, 0);
    if (n < m) {
      m = n;
      b = k;
    }
  }
  return b;
}
/** 手で追う例 */
export const DEMO = [34, 37, 40, 44, 47, 52, 55, 57, 56, 54] as const;
export const DEPTH6 = 6;
export const sgn = (r: number): string => (r > 0 ? `+${r.toLocaleString()}` : r < 0 ? `−${Math.abs(r).toLocaleString()}` : '0');
export const num = (v: number): string => (v < 0 ? `−${Math.abs(v).toLocaleString()}` : v.toLocaleString());
