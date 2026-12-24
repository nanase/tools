/** 地図の軸: 並べる値と、値と升目の対応 */
import { AXES, type Key, type Values } from './params';
import type { Rule } from './rule';

/** 割合の軸の刻み [%] */
const STEP = 2;
export const isShare = (k: Key): boolean => AXES[k][1] === '%';
/** 条件 r の項目 k を v にする。v は行の値（割合は %） */
export const withValue = (r: Rule, k: Key, v: number): Rule => ({ ...r, [k]: isShare(k) ? v / 100 : v });

/** 軸の値の並び。wide なら扉の数の軸を 100 枚まで広げる。pair は 2 つの軸の項目 */
export function axisValues(k: Key, v: Values, pair: readonly Key[], wide: boolean): number[] {
  if (isShare(k)) return Array.from({ length: 100 / STEP + 1 }, (_, i) => i * STEP);
  const doors = wide ? 100 : 30,
    lo = k === 'n' ? 3 : 1,
    hi = k === 'n' ? doors : pair.includes('n') ? doors - 2 : Math.max(6, v.n - 2);
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
}
/** 値が何番目の升目に当たるか。升目の間の値は小数になる */
export const cellOf = (k: Key, list: readonly number[], v: number): number => (isShare(k) ? v / STEP : v - list[0]);
/** 目盛りの数を書く値 */
export function tickValues(k: Key, list: readonly number[]): readonly number[] {
  if (isShare(k)) return [0, 20, 40, 60, 80, 100];
  const by = list.length > 40 ? 20 : list.length > 14 ? 5 : 2;
  return list.filter((v, i) => i === 0 || v % by === 0);
}
/** 並びの中で v に最も近い値から、d 個だけ動かした値 */
export function shift(list: readonly number[], v: number, d: number): number {
  let i = 0;
  list.forEach((x, j) => {
    if (Math.abs(x - v) < Math.abs(list[i] - v)) i = j;
  });
  return list[Math.min(list.length - 1, Math.max(0, i + d))];
}
