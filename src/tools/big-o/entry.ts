/** 数の部品の入力と増減 */

const VMAX = 1e6;
const DIGITS = 9;
/** 整数の − と + で移る値 */
const NUMS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 50, 100, 200, 500, 1000, 10000, 100000, 1000000];

/** 小数点より下の桁数 */
export const places = (v: number): number => (String(v).split('.')[1] ?? '').length;

/** 数字の入力。s は打った文字。fresh なら、次の 1 文字で今の数を消して打ち始める */
export interface Entry {
  s: string;
  fresh: boolean;
}
/** 0〜9・小数点・back を押した後の入力 */
export function press(q: Entry, k: string): Entry {
  if (k === 'back') return { s: q.fresh ? '' : q.s.slice(0, -1), fresh: false };
  const t = q.fresh ? '' : q.s;
  if (k === '.' ? t.includes('.') : t.replace('.', '').length >= DIGITS) return q;
  return { s: k === '.' && !t ? '0.' : t === '0' && k !== '.' ? k : t + k, fresh: false };
}
/** 入力した数。空や 0 なら 0 */
export const entered = (s: string): number => {
  const v = Number(s);
  return v > 0 ? Math.min(v, VMAX) : 0;
};
/** − か + を押した後の数。小数は、下から dp 桁めを 1 つ動かし、0 になるときは 1 つ下の桁を動かす。e は 3 とみなす */
export function bump(v0: number, d: number, dp: number): number {
  const v = v0 === Math.E ? 3 : v0,
    k = Math.max(dp, places(v));
  if (k) {
    const w = Number((v + d * 10 ** -k).toFixed(k));
    if (w > 0) return Math.min(VMAX, w);
    return k < DIGITS - 1 ? Number((v - 10 ** -(k + 1)).toFixed(k + 1)) : v;
  }
  return (d > 0 ? NUMS.find((q) => q > v) : NUMS.findLast((q) => q < v)) ?? v;
}
