/** 記録した木の調べ（形・条件の確認）と、段数の目安、何通りかの平均 */

import { makeKeys } from '@lib/algo/tree-keys';
import type { Def } from './defs';
import { makeOps } from './ops';
import { runTrace } from './run';
import type { Frame, Trace } from './trace';

export interface Shape {
  /** 中順のキー（B+木とBε木は葉のキーとバッファの追加） */
  keys: number[];
  depth: number;
  /** 全部の葉が同じ段か */
  uniform: boolean;
  nodes: number;
  /** 条件を破ったノードの数 */
  bad: number;
  /** キーの下限を割ったノードの数（根を除く） */
  low: number;
  fill: number;
}
/** コマの木の形を調べる */
export function inspect(t: Trace, f: Frame): Shape {
  const keys: number[] = [],
    leafD = new Set<number>(),
    bst = t.def.kind === 'bst';
  let nodes = 0,
    bad = 0,
    low = 0,
    slots = 0,
    used = 0;
  const walk = (id: number, d: number): void => {
    if (id < 0) return;
    const v = f.N[id];
    if (!v) {
      bad++;
      return;
    }
    const isRoot = id === f.root,
      cap = isRoot ? t.rootK : t.maxK;
    nodes++;
    slots += cap;
    used += v.k.length;
    if (bst) {
      walk(v.c[0], d + 1);
      keys.push(v.k[0]);
      walk(v.c[1], d + 1);
      leafD.add(d);
      return;
    }
    if (v.k.length > cap) bad++;
    if (!isRoot && v.k.length < t.minK) low++;
    for (let i = 1; i < v.k.length; i++) if (v.k[i] <= v.k[i - 1]) bad++;
    if (v.leaf) {
      leafD.add(d);
      keys.push(...v.k);
      return;
    }
    if (v.c.length !== v.k.length + 1) bad++;
    v.c.forEach((c, i) => {
      walk(c, d + 1);
      if (!t.leafCopy && i < v.k.length) keys.push(v.k[i]);
    });
    for (const b of v.buf) if (!b.del) keys.push(b.k);
  };
  if (f.root >= 0) walk(f.root, 1);
  return {
    keys,
    depth: leafD.size ? Math.max(...leafD) : 0,
    uniform: leafD.size <= 1,
    nodes,
    bad,
    low,
    fill: slots ? used / slots : 0,
  };
}

/** 段数の目安。bin は形を整えた二分探索木、bt は B+木、fan は B+木の次数 */
export interface Levels {
  bin: number;
  fan: number;
  bt: number;
}
/** キーとポインタの大きさ [バイト] と、ランダムな追加での充填率 */
export const ENTRY = 16;
export const FILL = 0.69;
export function levelsFor(rows: number, page: number): Levels {
  const fan = Math.floor(page / ENTRY);
  return {
    bin: Math.ceil(Math.log2(rows + 1)),
    fan,
    bt: Math.max(1, Math.ceil(Math.log(rows) / Math.log(fan * FILL))),
  };
}

export interface Avg {
  add: number;
  find: number;
  range: number;
  del: number;
  /** 追加 1 回で書くページ */
  wr: number;
  fill: number;
  depth: number;
}
/** n 個で何通りかのデータを試した 1 回あたりの読み書き */
export function average(d: Def, m: number, n = 31, tries = 8): Avg {
  const a: Avg = { add: 0, find: 0, range: 0, del: 0, wr: 0, fill: 0, depth: 0 };
  for (let s = 1; s <= tries; s++) {
    const keys = makeKeys('rand', n, s),
      ops = makeOps(keys, s, 'add'),
      t = runTrace(d, m, ops),
      i = inspect(t, t.frames[t.starts[1]]),
      [A, F, R, D] = t.totals;
    a.add += (A.r + A.w) / n;
    a.wr += A.w / n;
    a.find += (F.r + F.w) / ops[1].length;
    a.range += R.r + R.w;
    a.del += (D.r + D.w) / ops[3].length;
    a.fill += i.fill;
    a.depth += i.depth;
  }
  for (const k of Object.keys(a) as (keyof Avg)[]) a[k] /= tries;
  return a;
}
