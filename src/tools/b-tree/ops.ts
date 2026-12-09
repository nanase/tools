/** B木のページの入力。4 工程（追加・検索・範囲・削除）の操作の列を作る。キーは lib/algo/tree-keys.ts で作る */

import { findDelKeys } from '@lib/algo/tree-keys';
import type { Method } from './defs';

export type Op =
  | { t: 'add'; k: number }
  | { t: 'find'; k: number }
  | { t: 'range'; lo: number; hi: number }
  | { t: 'del'; k: number }
  | { t: 'bulk'; keys: readonly number[] };
export type StageOps = readonly [Op[], Op[], Op[], Op[]];

/** 4 工程の操作の列を作る */
export function makeOps(keys: readonly number[], seed: number, method: Method): StageOps {
  const { sorted, find, del } = findDelKeys(keys, seed),
    n = keys.length,
    a = Math.floor(n * 0.3),
    b = Math.min(n - 1, a + Math.max(3, Math.floor(n * 0.35)));
  return [
    method === 'bulk' ? [{ t: 'bulk', keys: sorted }] : keys.map((k): Op => ({ t: 'add', k })),
    find.map((k): Op => ({ t: 'find', k })),
    [{ t: 'range', lo: sorted[a], hi: sorted[b] }],
    del.map((k): Op => ({ t: 'del', k })),
  ];
}
