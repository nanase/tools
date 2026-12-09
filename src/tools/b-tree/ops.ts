/** B木のページの入力。キーを作り、4 工程（追加・検索・範囲・削除）の操作の列を作る */

import type { BarShape } from '@lib/algo/bar-shapes';
import { mulberry32 as rng } from '@lib/num/rng';
import type { Method } from './defs';

/** キーの最大値 */
export const vmOf = (n: number): number => (n <= 63 ? 99 : 999);

/** 重複しないキーを作り、形のとおりに並べる */
export function makeKeys(shape: BarShape, n: number, seed: number): number[] {
  const r = rng(seed * 7919 + n),
    vm = vmOf(n),
    pool = Array.from({ length: vm }, (_, i) => i + 1);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(r() * (vm - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const sorted = pool.slice(0, n).sort((a, b) => a - b);
  if (shape === 'ramp') return sorted;
  if (shape === 'down') return sorted.reverse();
  if (shape === 'saw') {
    /* 右上がりの山を 3 つ並べる */
    const part: number[][] = [[], [], []];
    sorted.forEach((v, i) => {
      part[i % 3].push(v);
    });
    return part.flat();
  }
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
  }
  return sorted;
}

export type Op =
  | { t: 'add'; k: number }
  | { t: 'find'; k: number }
  | { t: 'range'; lo: number; hi: number }
  | { t: 'del'; k: number }
  | { t: 'bulk'; keys: readonly number[] };
export type StageOps = readonly [Op[], Op[], Op[], Op[]];

/** 4 工程の操作の列を作る */
export function makeOps(keys: readonly number[], seed: number, method: Method): StageOps {
  const r = rng(seed * 104729 + 3),
    n = keys.length,
    sorted = [...keys].sort((a, b) => a - b),
    mix = [...keys];
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [mix[i], mix[j]] = [mix[j], mix[i]];
  }
  /* 検索はある 4 個とない 1 個 */
  let miss = sorted[n >> 1] + 1;
  while (keys.includes(miss)) miss++;
  const find: Op[] = [...mix.slice(0, 4).map((k): Op => ({ t: 'find', k })), { t: 'find', k: miss }],
    a = Math.floor(n * 0.3),
    b = Math.min(n - 1, a + Math.max(3, Math.floor(n * 0.35)));
  mix.reverse();
  return [
    method === 'bulk' ? [{ t: 'bulk', keys: sorted }] : keys.map((k): Op => ({ t: 'add', k })),
    find,
    [{ t: 'range', lo: sorted[a], hi: sorted[b] }],
    mix.slice(0, n >> 1).map((k): Op => ({ t: 'del', k })),
  ];
}
