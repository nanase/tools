/**
 * red-black-tree の計算の固定。model（5 種類の木の追加・検索・削除の記録、操作の生成、木の形の検査、平均）と、
 * B木と共通の lib/algo/tree-keys.ts（キーの生成）。
 * コマの全部は JSON のハッシュで固定し、数と代表のコマも読める形で残す。fig・params（描画と設定）は対象外
 */
import { makeKeys, vmOf } from '../../../src/lib/algo/tree-keys';
import {
  average,
  BIG_O,
  boundOf,
  DEFS,
  defOf,
  type Frame,
  howOf,
  inspect,
  makeOps,
  RULES,
  runTrace,
  STAGES,
} from '../../../src/tools/red-black-tree/model';
import { type Scenes, str } from '../support';

const scenes: Scenes = {};

/** コマの木を「キー:色 左/右/補助」の文字の列にする */
const nodes = (f: Frame): string[] =>
  Object.entries(f.N).map(([k, n]) => `${k}:${n.c} ${n.l ?? '-'}/${n.r ?? '-'}/${n.i}`);

/** 木の記録を、数・規則・代表のコマ・全コマのハッシュにまとめる。detail なら追加の終わりと最後の木も出す */
const traceOf = (id: string, shape: 'ramp' | 'down' | 'saw' | 'rand', n: number, seed: number, detail = false) => {
  const def = defOf(id);
  if (!def) throw new Error(id);
  const keys = makeKeys(shape, n, seed),
    t = runTrace(def, makeOps(keys, seed)),
    mid = t.frames[t.starts[1]],
    last = t.frames[t.frames.length - 1],
    form = (f: Frame) => {
      const { h, bh, even, order } = inspect(f);
      return { h, bh, even, order, root: f.root, cnt: f.cnt };
    };
  return {
    keys,
    starts: t.starts,
    totals: t.totals.map((c) => `${c.c}/${c.rot}/${c.pt}`),
    maxH: t.maxH,
    vm: t.vm,
    コマ数: t.frames.length,
    使った規則: [...new Set(t.frames.map((f) => f.rule).filter((r) => r !== null))].sort(),
    全コマ: str(JSON.stringify(t.frames)),
    追加の終わり: form(mid),
    最後: form(last),
    ...(detail
      ? { 追加の終わりの木: nodes(mid), 最後の木: nodes(last), 深さ: inspect(last).depth, 親: inspect(last).parent }
      : {}),
  };
};

/* 表 */
scenes['model/定義と規則と計算量'] = () => ({ DEFS, STAGES, RULES, BIG_O });
scenes['model/howOf と boundOf と vmOf'] = () => ({
  howOf: DEFS.map((d) => [howOf(d, 'add'), howOf(d, 'find'), howOf(d, 'del')]),
  boundOf: DEFS.map((d) => [d.kind, boundOf(d.kind, 1), boundOf(d.kind, 15), boundOf(d.kind, 100)]),
  vmOf: [1, 63, 64, 200].map(vmOf),
  defOf: [defOf('rb')?.name, defOf('avl')?.kind, defOf('なし')],
});

/* キーと操作 */
scenes['model/makeKeys 形ごと'] = () => ({
  ramp: makeKeys('ramp', 12, 1),
  down: makeKeys('down', 12, 1),
  saw: makeKeys('saw', 12, 1),
  rand: makeKeys('rand', 12, 1),
  別の種: makeKeys('rand', 12, 2),
  大きい: makeKeys('rand', 80, 3),
  一個: makeKeys('rand', 1, 4),
  空: makeKeys('rand', 0, 4),
});
scenes['model/makeOps'] = () => {
  const keys = makeKeys('rand', 15, 5);
  return { keys, ops: makeOps(keys, 5), 別の種: makeOps(keys, 6)[1], 二個: makeOps([3, 9], 1) };
};

/* 木の種類ごとの記録 */
for (const d of DEFS) {
  scenes[`runTrace/${d.id} 乱数 20 個`] = () => traceOf(d.id, 'rand', 20, 3, d.id === 'rb' || d.id === 'avl');
  scenes[`runTrace/${d.id} 昇順 12 個`] = () => traceOf(d.id, 'ramp', 12, 1);
}
scenes['runTrace/降順とのこぎり 赤黒木と AVL'] = () => ({
  rb降順: traceOf('rb', 'down', 14, 2),
  avlのこぎり: traceOf('avl', 'saw', 14, 2),
});
scenes['runTrace/小さい入力'] = () => {
  const out: Record<string, unknown> = {};
  for (const d of DEFS)
    out[d.id] = {
      一個: traceOf(d.id, 'rand', 1, 1).totals,
      二個: traceOf(d.id, 'ramp', 2, 1).totals,
      三個: traceOf(d.id, 'down', 3, 1).totals,
    };
  return out;
};

/* inspect と average */
scenes['inspect/空と一つ'] = () => ({
  空: inspect({ N: {}, root: null }),
  一つ: inspect({ N: { 5: { c: 0, l: null, r: null, i: 0 } }, root: 5 }),
  黒の数が違う: inspect({
    N: { 5: { c: 0, l: 3, r: null, i: 0 }, 3: { c: 0, l: null, r: null, i: 0 } },
    root: 5,
  }),
});
scenes['average/種類ごとの平均'] = () => Object.fromEntries(DEFS.map((d) => [d.id, average(d, 15, 3)]));

export default scenes;
