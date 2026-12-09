/**
 * sort の計算の固定。algorithms と系統ごとの手順（exchange・selection・insertion・merge・partition・noncomparison・network・slow。全アルゴリズムの操作の回数）・data（並びの生成と標本化）・recorder（記録と印）・run（再生の状態）。
 * 対象外: fig・params・audio（別の固定）・client
 */
import { ALGS } from '../../../src/tools/sort/algorithms';
import { DISTS, gen, resample } from '../../../src/tools/sort/data';
import { pack, Rec } from '../../../src/tools/sort/recorder';
import { countOps, Run, ranks } from '../../../src/tools/sort/run';
import type { Scenes } from '../support';

const scenes: Scenes = {};

/* data: 種類ごとの並び。32 個ずつ全部見る */
for (const [k] of DISTS) scenes[`data/gen ${k}`] = () => gen(k, 32, 7);
scenes['data/resample 縮小'] = () => resample(gen('random', 64, 3), 16);
scenes['data/resample 拡大'] = () => resample([3, 1, 2], 10);

/* algorithms: 全アルゴリズムを、同じ並びの入力で回して操作の回数を固定する */
const input = gen('random', 48, 11);
scenes['algorithms/countOps 全アルゴリズム'] = () =>
  Object.fromEntries(ALGS.map((a) => [a.id, countOps(a, input, 200000)]));
scenes['algorithms/countOps 逆順'] = () =>
  Object.fromEntries(ALGS.map((a) => [a.id, countOps(a, gen('reversed', 24, 1), 200000).total]));
scenes['algorithms/メタ情報'] = () =>
  ALGS.map((a) => ({ id: a.id, s: a.s, g: a.g, st: a.st, b: a.b, a: a.a, w: a.w, m: a.m, lim: a.lim }));

/* run */
scenes['run/ranks'] = () => ranks([30, 10, 20, 10]);
scenes['run/Run 終わりまで'] = () => {
  const out: Record<string, unknown> = {};
  for (const id of ['bubble', 'quick', 'merge', 'heap', 'radix-lsd']) {
    const alg = ALGS.find((a) => a.id === id);
    if (!alg) continue;
    const r = new Run(alg, gen('random', 24, 5), 200000);
    out[id] = { total: r.total, trunc: r.trunc, final: r.final, used: r.used, vm: r.vm, auxN: r.auxN, init: r.init };
  }
  return out;
};
scenes['run/Run 途中の状態'] = () => {
  const alg = ALGS[0];
  const r = new Run(alg, gen('random', 16, 2), 200000);
  const at: unknown[] = [];
  for (const p of [0, 10, 40, Math.floor(r.total / 2), r.total]) {
    r.seek(p);
    at.push({ p, pos: r.pos, a: Array.from(r.a), c: r.c, p1: r.p1, p2: r.p2, done: r.done });
  }
  return at;
};

/* recorder */
scenes['recorder/pack'] = () => [pack(0, 0, 0), pack(3, 5, 7), pack(15, 16382, 16382)];
scenes['recorder/Rec 初期状態'] = () => {
  const r = new Rec([5, 2, 9, 1], 1000, true);
  return { n: r.n, vm: r.vm, km: r.km, a: Array.from(r.a), c: r.c, real: r.real };
};

export default scenes;
