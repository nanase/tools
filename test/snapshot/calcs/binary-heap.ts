/**
 * binary-heap の計算の固定。model（8 種のヒープの操作の記録・回数・計算量の表）。
 * 対象外: fig・params・client。クラスの記録は場面ごとにコマの総数・最後のコマ・全コマの文字のハッシュで固定する
 */
import {
  ADD_MAX,
  BIG_O,
  barVals,
  countOp,
  DEFS,
  defOf,
  howOf,
  isAmortized,
  isPointer,
  KEYS,
  levelOf,
  levelsOf,
  type OpKey,
  opName,
  parentOf,
  runTrace,
  sortTokens,
  storeTokens,
  type Trace,
  totalOf,
  VM,
} from '../../../src/tools/binary-heap/model';
import { type Scenes, str } from '../support';

/** 記録の要約: コマの数・最後のコマ・全コマのハッシュ・値と回数 */
function digest(t: Trace): unknown {
  const last = t.frames[t.frames.length - 1];
  return {
    frames: t.frames.length,
    n: t.n,
    vals: t.vals,
    cap: t.cap,
    last,
    all: str(JSON.stringify(t.frames)),
  };
}

const vals = barVals('rand', 12, 5);
const mixed: OpKey[] = ['add', 'add', 'peek', 'pop', 'change', 'pop', 'change', 'peek'];

const scenes: Scenes = {};

scenes['model/表と定数'] = () => ({
  VM,
  ADD_MAX,
  DEFS,
  KEYS,
  BIG_O,
  howOf: DEFS.map((d) => KEYS.map(([k]) => howOf(d, k))),
  defOf: [defOf('bin')?.name, defOf('fb')?.kind, defOf('zz')],
  isPointer: DEFS.map(isPointer),
  amortized: DEFS.map((d) => KEYS.map(([k]) => isAmortized(d, k))),
  opName: [opName('add', true), opName('peek', true), opName('pop', false), opName('change', false)],
});
scenes['model/barVals 形ごと'] = () => ({
  ramp: barVals('ramp', 8, 1),
  down: barVals('down', 8, 1),
  saw: barVals('saw', 12, 1),
  rand: barVals('rand', 12, 1),
  one: barVals('ramp', 1, 1),
  empty: barVals('rand', 0, 1),
});
scenes['model/levelOf・parentOf'] = () => ({
  level2: Array.from({ length: 12 }, (_, i) => levelOf(i, 2)),
  level4: Array.from({ length: 12 }, (_, i) => levelOf(i, 4)),
  levels: [0, 1, 2, 3, 7, 8, 15].map((n) => [levelsOf(n, 2), levelsOf(n, 4)]),
  parent: Array.from({ length: 10 }, (_, i) => [parentOf(i, 2), parentOf(i, 4)]),
});

/* 8 種のヒープそれぞれで、同じ入力を最大値・最小値で通す */
for (const d of DEFS) {
  scenes[`model/runTrace ${d.id} 追加と取り出し`] = () => digest(runTrace(d, { vals, tokens: storeTokens('add', 12) }));
  scenes[`model/runTrace ${d.id} 混合の操作`] = () =>
    digest(
      runTrace(d, { vals, pre: storeTokens('add', 6), tokens: mixed, seed: 3, startSay: '始め', endSay: '終わり' }),
    );
  scenes[`model/runTrace ${d.id} 最小値で構築`] = () =>
    digest(runTrace(d, { vals, tokens: ['build', 'pop', 'pop', 'peek'], max: false, seed: 9 }));
}
scenes['model/runTrace 空のヒープ'] = () =>
  Object.fromEntries(DEFS.map((d) => [d.id, digest(runTrace(d, { vals: [], tokens: ['peek', 'pop', 'change'] }))]));
scenes['model/runTrace 1 要素'] = () =>
  Object.fromEntries(DEFS.map((d) => [d.id, digest(runTrace(d, { vals: [7], tokens: ['add', 'pop', 'pop'] }))]));

scenes['model/sortTokens・totalOf'] = () =>
  Object.fromEntries(
    DEFS.map((d) => {
      const store = storeTokens('add', 12);
      const sort = sortTokens(d, { vals }, store);
      return [
        d.id,
        {
          sorts: sort.length,
          store: totalOf(d, { vals, tokens: store }),
          sort: totalOf(d, { vals, pre: store, tokens: sort }),
          build: sortTokens(d, { vals, max: false }, storeTokens('build', 12)).length,
        },
      ];
    }),
  );
scenes['model/countOp 回数の表'] = () =>
  Object.fromEntries(DEFS.map((d) => [d.id, Object.fromEntries(KEYS.map(([k]) => [k, countOp(d, k, 16)]))]));
scenes['model/countOp 最小値と n の違い'] = () => ({
  min: DEFS.map((d) => countOp(d, 'pop', 8, false)),
  n1: DEFS.map((d) => countOp(d, 'peek', 1)),
});

export default scenes;
