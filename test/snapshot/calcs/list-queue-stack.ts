/**
 * list-queue-stack の計算の固定。model（7 種のデータ構造の操作の記録・バーの並び・操作の列・計算量の確かめ）を通す。
 * 1 手ごとの記録は、場面で読める長さの 1 行に縮めて返す。
 * 対象外: fig・params・client・描画
 */

import { type BarShape, SHAPES, shapeAt } from '../../../src/lib/algo/bar-shapes';
import {
  barVals,
  baseTokens,
  canRun,
  DEFS,
  type Def,
  defOf,
  KEYS,
  opCurve,
  outSlot,
  type Rule,
  rng,
  runTrace,
  SIZES,
  type Token,
  type Trace,
  VM,
} from '../../../src/tools/list-queue-stack/model';
import type { Scenes } from '../support';

const scenes: Scenes = {};

/** 1 手ごとの記録を縮める。items は null を _ にし、読み・書き・つなぎ替え・たどりを添える */
const line = (t: Trace): unknown => {
  const f = t.frames;
  return {
    手数: f.length,
    outs: t.outs,
    slots: t.slots,
    cap: t.cap,
    vals: t.vals,
    最後: (({ items, ...r }) => ({ ...r, items: items.map((v) => v ?? '_').join(',') }))(f[f.length - 1]),
    各手: f.map((x) => {
      const m = [x.tok, x.items.map((v) => v ?? '_').join(','), x.say];
      if (x.r.length) m.push(`r${x.r.join(',')}`);
      if (x.w.length) m.push(`w${x.w.join(',')}`);
      if (x.lk.length) m.push(`l${x.lk.join(',')}`);
      if (x.wk !== null) m.push(`k${x.wk}`);
      return m.join(' ');
    }),
  };
};

const vals = (n: number): number[] => barVals('rand', n, 3);
const get = (id: string): Def => {
  const d = defOf(id);
  if (!d) throw new Error(id);
  return d;
};

/* 定数・表 */
scenes['model/定数と表'] = () => ({
  VM,
  SIZES,
  KEYS,
  SHAPES,
  defs: DEFS.map((d) => ({
    id: d.id,
    name: d.name,
    shape: d.shape,
    order: d.order,
    mem: d.mem,
    rule: d.rule,
    noIn: d.noIn,
    ops: d.ops.map((o) => [o.key, o.label, o.o, o.add, o.amort ?? false]),
  })),
});
scenes['model/defOf'] = () => ({ stack: defOf('stack')?.name, ring: defOf('ring')?.name, 無い: defOf('x') ?? null });

/* バーの並び */
scenes['model/shapeAt と barVals'] = () => {
  const out: Record<string, unknown> = {};
  for (const [k] of SHAPES) {
    const r = rng(2);
    out[k] = {
      x: [0, 0.25, 0.5, 0.99, 1].map((x) => shapeAt(k as BarShape, x, r)),
      bars: barVals(k, 8, 4),
    };
  }
  out.境目 = { n1: barVals('ramp', 1, 1), n0: barVals('rand', 0, 1), 大きい: barVals('saw', 40, 9) };
  return out;
};
scenes['model/baseTokens'] = () => ({
  bulk: baseTokens('bulk', 4, 1),
  mix: baseTokens('mix', 8, 1),
  mix別の種: baseTokens('mix', 8, 2),
  n0: baseTokens('mix', 0, 1),
});
scenes['model/outSlot と canRun'] = () => ({
  slot: [
    [0, 3, 5],
    [2, 3, 5],
    [4, 8, 5],
    [7, 8, 5],
  ].map(([r, o, n]) => outSlot(r, o, n)),
  canRun: DEFS.map((d) => d.ops.map((o) => [canRun(o, 0, 5), canRun(o, 3, 5), canRun(o, 5, 5)])),
});

/* 7 種を、まとめて入れて出す */
for (const d of DEFS)
  scenes[`model/runTrace ${d.id} まとめて`] = () =>
    line(runTrace(d, { n: 5, vals: vals(5), tokens: baseTokens('bulk', 5, 1) }));

/* 交互・入れる場所と出す場所の決まり */
for (const d of DEFS)
  scenes[`model/runTrace ${d.id} 交互`] = () =>
    line(runTrace(d, { n: 6, vals: vals(6), tokens: baseTokens('mix', 6, 2), seed: 5 }));

scenes['model/runTrace 入れる場所と出す場所'] = () => {
  const out: Record<string, unknown> = {};
  const rules: [string, Rule][] = [
    ['左右', { in: 'left', out: 'right' }],
    ['右左', { in: 'right', out: 'left' }],
    ['rand', { in: 'rand', out: 'left' }],
    ['sort', { in: 'sort', out: 'right' }],
  ];
  for (const id of ['deque', 'array', 'sll', 'dll'])
    for (const [k, rule] of rules)
      out[`${id} ${k}`] = ((t) => ({ items: t.frames[t.frames.length - 1].items, outs: t.outs }))(
        runTrace(get(id), { n: 5, vals: vals(5), tokens: baseTokens('mix', 5, 3), rule, seed: 8 }),
      );
  return out;
};

/* 個別の操作を、先に何個か入れてから行う */
scenes['model/runTrace 個別の操作'] = () => {
  const out: Record<string, unknown> = {};
  for (const d of DEFS)
    for (const op of d.ops) {
      const t = runTrace(d, { n: 6, vals: vals(6), tokens: [op.key, op.key], pre: 4, seed: 11 });
      const f = t.frames[t.frames.length - 1];
      out[`${d.id} ${op.key}`] =
        `${f.items.map((v) => v ?? '_').join(',')} r${f.reads} w${f.writes} max${f.max} sz${f.size} hd${f.hd} ${f.say}`;
    }
  return out;
};
scenes['model/runTrace 空と満杯'] = () => {
  const out: Record<string, unknown> = {};
  for (const d of DEFS) {
    const toks: Token[] = ['out', 'get', 'back-', 'front-', 'mid-', 'find'];
    out[`${d.id} 空`] = ((t) => ({ 各手: (line(t) as { 各手: string[] }).各手, outs: t.outs }))(
      runTrace(d, { n: 3, vals: vals(3), tokens: toks }),
    );
    out[`${d.id} 満杯`] = ((t) => ({
      手数: t.frames.length,
      最後: t.frames[t.frames.length - 1].items,
      outs: t.outs,
      vals: t.vals,
    }))(
      runTrace(d, {
        n: 2,
        vals: vals(2),
        tokens: ['in', 'in', 'in', 'in', 'in', 'in', 'in', 'in', 'front+', 'back+'],
        pre: 0,
      }),
    );
  }
  return out;
};
scenes['model/runTrace 待ちと順'] = () => {
  const out: Record<string, unknown> = {};
  for (const id of ['queue', 'stack', 'ring']) {
    const t = runTrace(get(id), { n: 8, vals: vals(8), tokens: baseTokens('mix', 8, 6), seed: 6 });
    const { wS, wN, wM, ord, hd, size, max } = t.frames[t.frames.length - 1];
    out[id] = { wS, wN, wM, ord, hd, size, max, outs: t.outs };
  }
  return out;
};

/* 計算量の確かめ */
scenes['model/opCurve'] = () => Object.fromEntries(DEFS.map((d) => [d.id, d.ops.map((o) => [o.key, opCurve(d, o)])]));
scenes['model/opCurve 大きさの指定'] = () => ({
  配列の追加: opCurve(get('array'), get('array').ops[1], [1, 2, 3, 100]),
  リスト末尾: opCurve(get('sll'), get('sll').ops[1], [1, 3, 5]),
  空: opCurve(get('stack'), get('stack').ops[0], []),
});

export default scenes;
