/**
 * b-tree の計算の固定。defs（方式の定義）・ops（操作の列の生成）・lib/algo/tree-keys.ts（キーの生成）・run（全 7 種の木の実行）・analysis（形の検査・段数の目安・平均の回数）。
 * 実行の記録（コマ）は大きいので、工程ごとの回数・木の形・コマの要約で固定する。
 * client・fig・params は対象外（DOM・描画・入力の定義）
 */

import { makeKeys, vmOf } from '../../../src/lib/algo/tree-keys';
import { average, ENTRY, FILL, inspect, levelsFor } from '../../../src/tools/b-tree/analysis';
import { BIG_O, DEFS, defOf, howOf, type Method, STAGES } from '../../../src/tools/b-tree/defs';
import { makeOps } from '../../../src/tools/b-tree/ops';
import { runTrace } from '../../../src/tools/b-tree/run';
import type { Frame, Trace } from '../../../src/tools/b-tree/trace';
import { type Scenes, str } from '../support';

const SHAPES = ['rand', 'ramp', 'down', 'saw'] as const;

/** コマの木を、キーの並びの入れ子（[キー…] と子）にして文字にする。バッファの印も付ける */
function tree(f: Frame): string {
  const walk = (id: number): string => {
    const v = f.N[id];
    if (!v) return '×';
    const buf = v.buf.length ? `+${v.buf.map((b) => (b.del ? `-${b.k}` : b.k)).join(',')}` : '';
    const own = `${v.k.join(' ')}${buf}`;
    if (v.leaf && !v.c.length) return `[${own}]`;
    return `[${own} ${v.c.map((c) => (c < 0 ? '_' : walk(c))).join(' ')}]`;
  };
  return f.root >= 0 ? walk(f.root) : '(空)';
}

/** 記録の要約: 回数・工程の境・最大の段数・工程の終わりの木の形と検査・コマごとの回数の列 */
function digest(t: Trace) {
  /* 追加の終わりと削除の終わり（最後のコマ）の木 */
  const ends = [t.starts[1] - 1, t.frames.length - 1];
  const sh = (f: Frame) => {
    const v = inspect(t, f);
    return `depth ${v.depth} nodes ${v.nodes} bad ${v.bad} low ${v.low} uniform ${v.uniform} fill ${Math.round(v.fill * 1e4) / 1e4} keys ${v.keys.join(',')}`;
  };
  return {
    cfg: [t.m, t.maxK, t.minK, t.rootK, t.vm, t.bufCap, t.leafCopy ? 1 : 0, t.maxDepth],
    frames: t.frames.length,
    starts: t.starts,
    totals: t.totals.map((c) => [c.r, c.w, c.c, c.s, c.m]),
    keys: t.keys,
    ends: ends.map((i) => `${i} root ${t.frames[i].root} ${tree(t.frames[i])} | ${sh(t.frames[i])}`),
    cnt: t.frames.flatMap((f) => [f.cnt.r, f.cnt.w, f.cnt.c, f.cnt.s, f.cnt.m]),
    says: str(t.frames.map((f) => f.say).join('\n')),
    marks: t.frames.flatMap((f) => [f.r.length, f.w.length, f.hot.length, f.got.length, f.stale.length]),
  };
}

const scenes: Scenes = {
  /* 表と定数 */
  'model/DEFS defOf howOf': () => ({
    defs: DEFS,
    found: DEFS.map((d) => defOf(d.id)?.name),
    none: defOf('x'),
    how: DEFS.map((d) => STAGES.map(([k]) => howOf(d, k))),
  }),
  'model/STAGES BIG_O 定数': () => ({ STAGES, BIG_O, ENTRY, FILL, vm: [1, 31, 63, 64, 255].map(vmOf) }),

  /* キーと操作の列 */
  ...Object.fromEntries(
    SHAPES.map((s) => [`model/makeKeys ${s}`, () => [makeKeys(s, 15, 3), makeKeys(s, 100, 5), makeKeys(s, 7, 1)]]),
  ),
  'model/makeKeys 種の違い': () => [1, 2, 3].map((seed) => makeKeys('rand', 15, seed)),
  'model/makeOps add': () => {
    const keys = makeKeys('rand', 15, 2);
    return { keys, ops: makeOps(keys, 2, 'add') };
  },
  'model/makeOps bulk': () => {
    const keys = makeKeys('saw', 15, 2);
    return makeOps(keys, 4, 'bulk');
  },
  'model/makeOps 最小': () => makeOps(makeKeys('rand', 7, 1), 1, 'add'),

  /* 7 種の木の実行: キー 15 個、次数 4。実行の記録を要約する */
  ...Object.fromEntries(
    DEFS.map((d) => [
      `model/runTrace ${d.id}`,
      () => {
        const keys = makeKeys('rand', 15, 2);
        return digest(runTrace(d, 4, makeOps(keys, 2, 'add')));
      },
    ]),
  ),
  /* 次数と入れ方を変える（td は奇数の次数を偶数にする。bs は次数 6 で下限が変わる） */
  ...Object.fromEntries(
    (
      [
        ['b', 3, 'add', 'ramp'],
        ['bp', 5, 'bulk', 'ramp'],
        ['bs', 6, 'add', 'down'],
        ['td', 5, 'add', 'saw'],
        ['be', 4, 'bulk', 'saw'],
      ] as const satisfies readonly (readonly [string, number, Method, (typeof SHAPES)[number]])[]
    ).map(([id, m, method, shape]) => [
      `model/runTrace ${id} 次数${m} ${method} ${shape}`,
      () => {
        const d = defOf(id);
        if (!d) throw new Error(id);
        const keys = makeKeys(shape, 14, 4);
        return digest(runTrace(d, m, makeOps(keys, 4, method)));
      },
    ]),
  ),
  'model/runTrace 空で解放 bp': () => {
    const d = defOf('bp');
    if (!d) throw new Error('bp');
    const keys = makeKeys('rand', 14, 6),
      ops = makeOps(keys, 6, 'add');
    const f = digest(runTrace(d, 4, ops, { free: true })),
      k = digest(runTrace(d, 4, ops));
    return { free: f.totals, keep: k.totals, freeEnds: f.ends, keepEnds: k.ends };
  },
  'model/runTrace キーの最大値の指定': () => {
    const d = defOf('b');
    if (!d) throw new Error('b');
    const t = runTrace(d, 4, makeOps(makeKeys('rand', 10, 1), 1, 'add'), { vm: 500 });
    return { vm: t.vm, totals: t.totals };
  },

  /* inspect: 途中のコマの形（追加の途中・削除の途中） */
  'model/inspect 途中のコマ': () => {
    const d = defOf('b');
    if (!d) throw new Error('b');
    const t = runTrace(d, 4, makeOps(makeKeys('rand', 15, 8), 8, 'add'));
    return [0, 5, 20, t.starts[1], t.starts[3] + 4, t.frames.length - 1].map((i) => ({
      i,
      tree: tree(t.frames[i]),
      shape: inspect(t, t.frames[i]),
    }));
  },

  /* levelsFor・average */
  'model/levelsFor': () =>
    [
      [1, 4096],
      [1000, 4096],
      [1e6, 4096],
      [1e9, 16384],
      [1e6, 512],
    ].map(([rows, page]) => ({ rows, page, ...levelsFor(rows, page) })),
  'model/average 全種': () => Object.fromEntries(DEFS.map((d) => [d.id, average(d, 4, 15, 3)])),
  'model/average 次数と個数': () => {
    const d = defOf('bp');
    if (!d) throw new Error('bp');
    return [
      [3, 15],
      [6, 31],
      [8, 63],
    ].map(([m, n]) => ({ m, n, avg: average(d, m, n, 2) }));
  },
};

export default scenes;
