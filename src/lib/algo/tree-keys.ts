/**
 * B木と赤黒木のページの入力。重複しないキーを作って形のとおりに並べ、検索と削除の工程で使うキーを選ぶ。
 * 工程ごとの操作の列は、それぞれのページが組み立てる
 */

import { mulberry32 as rng } from '../num/rng';
import type { BarShape } from './bar-shapes';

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

/** 検索と削除の工程のキー。検索はある 4 個とない 1 個、削除は半分。sorted はキーを小さい順に並べたもの */
export function findDelKeys(
  keys: readonly number[],
  seed: number,
): { sorted: number[]; find: number[]; del: number[] } {
  const r = rng(seed * 104729 + 3),
    n = keys.length,
    sorted = [...keys].sort((a, b) => a - b),
    mix = [...keys];
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [mix[i], mix[j]] = [mix[j], mix[i]];
  }
  let miss = sorted[n >> 1] + 1;
  while (keys.includes(miss)) miss++;
  const find = [...mix.slice(0, 4), miss];
  mix.reverse();
  return { sorted, find, del: mix.slice(0, n >> 1) };
}
