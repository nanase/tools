/**
 * clustering の計算の固定。core（共通の処理と評価）・data（データの生成と基準）・methods（手法の一覧）・algos（全手法の実行と点の抽出）・
 * prototype・hierarchy・distribution・graph（algos から全手法を通す。density・neural もここで通る）。
 * 実行結果（Run）は、ラベル・評価・反復・コマ数・コマ全体のハッシュ・側の図のハッシュにまとめて固定する。
 * client・playback・one-view・cmp-view・list-view・draw-input・cut-drag・state・compute・result・worker・fig・params・Theory は
 * DOM・Worker・描画・保存した値の読み出し・ページの状態に頼るので対象外
 */
import { createHash } from 'node:crypto';
import { ALGOS, runLimited } from '../../../src/tools/clustering/algos';
import {
  ACC,
  aligner,
  argmaxSoft,
  ari,
  assignAll,
  BIG,
  bisectors,
  cens,
  compLabels,
  type Data,
  d2,
  edgesSeg,
  finish,
  fitTime,
  flat,
  frameAt,
  gauss,
  INK,
  initCenters,
  knnGraph,
  NOISE,
  nearestC,
  newLabels,
  type Params,
  type Run,
  range,
  rng,
  SMALL,
  shuffle,
  thin,
  trails,
  wardWeighted,
} from '../../../src/tools/clustering/core';
import { BOX, ctxOf, DATA, type DataId, dataOf, drawnData, makeData } from '../../../src/tools/clustering/data';
import { digamma } from '../../../src/tools/clustering/distribution';
import { eigh, prim } from '../../../src/tools/clustering/graph';
import { BRANCH } from '../../../src/tools/clustering/hierarchy';
import { DEF_SEL, FAMILIES, findMethod, METHODS, methodOf } from '../../../src/tools/clustering/methods';
import { bic } from '../../../src/tools/clustering/prototype';
import { type Scenes, show } from '../support';

const scenes: Scenes = {};
const sha = (v: unknown): string => createHash('sha1').update(show(v)).digest('hex').slice(0, 12);

/**
 * Run の 1 行の要約。コマ・時刻・側の図・ラベルは全部の値のハッシュにして、小さな違いも見つける。
 * 数は評価と回数、クラスタの大きさを読めるように残す
 */
function digest(r: Run): string {
  const size = new Map<number, number>();
  for (const v of r.labels) size.set(v, (size.get(v) ?? 0) + 1);
  const sizes = [...size.entries()].sort((a, b) => a[0] - b[0]).map(([c, n]) => `${c}:${n}`);
  return [
    `cl ${r.nc} noise ${r.noise} ari ${show(r.ari)} it ${r.iters} dist ${r.dist} sse ${show(r.sse)} ll ${show(r.ll)}`,
    `T ${show(r.T)} frames ${r.frames.length} sizes ${sizes.join(',')}`,
    `L ${sha(Array.from(r.labels))} F ${sha(r.frames)} t ${sha(r.t)} S ${r.side ? sha(r.side) : '-'} st ${sha(r.frames.map((f) => f.st))}${r.softC ? ` soft ${r.softC.join(',')}` : ''}${r.subL ? ` sub ${r.subL.length}` : ''}`,
    JSON.stringify(r.frames[r.frames.length - 1].say),
  ].join(' | ');
}
const params = (id: string, d: Data, seed = 1): Params => ({ ...methodOf(id).def(ctxOf(d)), seed });

/* data */
scenes['data/DATA 一覧と箱'] = () => ({ BOX, DATA, bisector: dataOf('moons'), none: dataOf('x') ?? null });
for (const D of DATA) {
  scenes[`data/makeData ${D.id}`] = () => {
    const d = makeData(D.id, 90, 3);
    return { id: d.id, n: d.n, k: d.k, none: d.none, x: d.x, y: d.y, t: d.t };
  };
}
scenes['data/makeData 外れ値と種'] = () => {
  const a = makeData('blobs', 60, 1, 0.1),
    b = makeData('blobs', 60, 2),
    c = makeData('blobs', 60, 1, 0.1);
  return {
    a: { x: a.x, t: a.t, out: a.t.filter((v) => v < 0).length },
    bの違い: a.x.some((v, i) => v !== b.x[i]),
    再現: a.x.every((v, i) => v === c.x[i]),
  };
};
scenes['data/makeData 箱への切り詰め'] = () => {
  const d = makeData('varied', 200, 5);
  return { xMin: Math.min(...d.x), xMax: Math.max(...d.x), yMin: Math.min(...d.y), yMax: Math.max(...d.y), n: d.n };
};
scenes['data/drawnData'] = () => ({
  三群: drawnData([0.1, 0.2, 0.9, 1.0, 1.5, 2, -1], [0.1, 0.2, 0.5, 0.6, 0.9, 1.2, -1], [0, 0, 1, 1, 2, 2, 2]),
  一群: drawnData([0.3, 0.4], [0.3, 0.5], [0, 0]),
  空: drawnData([], [], []),
});
scenes['data/ctxOf 基準'] = () => {
  const out: Record<string, unknown> = {};
  for (const D of DATA) for (const n of [30, 300, 1200]) out[`${D.id} ${n}`] = ctxOf(makeData(D.id, n, 1));
  const dr = makeData('blobs', 80, 4);
  const draw = drawnData(Array.from(dr.x), Array.from(dr.y), Array.from(dr.t));
  out.描いたデータ = ctxOf(draw);
  const again = ctxOf(draw);
  out.キャッシュ = ctxOf(draw) === again;
  return out;
};

/* core */
scenes['core/定数'] = () => ({ INK, ACC, BIG, SMALL, NOISE });
scenes['core/rng・gauss・shuffle・range'] = () => {
  const r = rng(5),
    g = rng(5);
  return {
    r: Array.from({ length: 6 }, () => r()),
    gauss: Array.from({ length: 6 }, () => gauss(g)),
    shuffle: shuffle(range(10), rng(3)),
    空: shuffle([], rng(3)),
    range: [range(0), range(5)],
  };
};
const small = () => makeData('blobs', 60, 2);
scenes['core/距離と割り当て'] = () => {
  const d = small(),
    cx = [0.3, 1.2, 0.8],
    cy = [0.3, 0.3, 0.7];
  return {
    d2: [d2(d, 0, 1), d2(d, 5, 5), d2(d, 3, 40)],
    nearest: [0, 1, 2, 30, 59].map((i) => nearestC(d, i, cx, cy)),
    assignAll: assignAll(d, cx, cy),
    newLabels: newLabels(5),
    cens: [cens(cx, cy), cens([1], [2], 'ring')],
    flat: flat(d, [
      [0, 1],
      [2, 3],
    ]),
    trails: trails([
      [
        [0, 0],
        [1, 1],
        [2, 1],
      ],
      [[3, 3]],
    ]),
  };
};
scenes['core/initCenters'] = () => {
  const d = small();
  return {
    pp: initCenters(d, 3, true, rng(4)),
    random: initCenters(d, 3, false, rng(4)),
    点より多いk: initCenters(makeData('blobs', 3, 1), 5, false, rng(1))[0].length,
    k1: initCenters(d, 1, true, rng(2)),
  };
};
scenes['core/knnGraph・edgesSeg・compLabels'] = () => {
  const d = small(),
    adj = knnGraph(d, 4);
  return {
    adj: adj.slice(0, 6).map((s) => [...s].sort((a, b) => a - b)),
    degree: adj.map((s) => s.size),
    seg: edgesSeg(d, adj),
    comp: compLabels(8, [
      [0, 1],
      [1, 2],
      [4, 5],
      [6, 6],
    ]),
    comp空: compLabels(3, []),
    kが大きい: knnGraph(makeData('blobs', 4, 1), 10).map((s) => [...s].sort()),
  };
};
scenes['core/wardWeighted・argmaxSoft'] = () => ({
  ward: wardWeighted([0, 0.1, 1, 1.1, 2], [0, 0, 1, 1, 2], [1, 1, 2, 2, 0], 3),
  ward1: wardWeighted([0, 1], [0, 1], [1, 1], 1),
  ward全部: wardWeighted([0, 1], [0, 1], [1, 1], 5),
  argmax: argmaxSoft(Float32Array.from([0.1, 0.9, 0.5, 0.5, 0.2, 0.3, 0.4, 0.1, 0.5]), 3, 3),
});
scenes['core/ari と aligner'] = () => {
  const t = [0, 0, 1, 1, 2, 2, -1],
    d = { ...small(), n: 7, t: Int16Array.from(t), none: false } as Data;
  return {
    一致: ari(t, [0, 0, 1, 1, 2, 2, 5]),
    入れ替え: ari(t, [2, 2, 0, 0, 1, 1, 0]),
    ばらばら: ari([0, 0, 0, 1, 1, 1], [0, 1, 2, 0, 1, 2]),
    ノイズ: ari([0, 0, 1, 1], [-1, -1, -1, -1]),
    全部同じ: ari([0, 0, 0, 0], [0, 0, 0, 0]),
    align: [0, 1, 2, 3, -1].map(aligner(d, [1, 1, 0, 0, 2, 2, 3])),
    消えたクラスタ: aligner(d, [5, 5, 5, 5, 5, 5, 5])(9),
  };
};
scenes['core/finish・frameAt・thin・fitTime'] = () => {
  const d = { ...small(), n: 6, t: Int16Array.from([0, 0, 1, 1, 2, 2]), none: false } as Data;
  const mk = () =>
    finish(
      {
        frames: Array.from({ length: 12 }, (_, i) => ({
          st: Math.floor(i / 4),
          say: `s${i}`,
          ms: 100 + i * 10,
          l: Int16Array.from([2, 2, 0, 0, 1, 1]),
          cen: [{ x: 0, y: 0, c: 1 }],
        })),
        iters: 3,
        dist: 7,
      },
      d,
      [2, 2, 0, 0, 1, 1],
    );
  const r = mk();
  const th = thin(r, 6);
  const fit = fitTime(r, 500);
  return {
    r: digest(r),
    cen色: r.frames[0].cen?.[0].c,
    frameAt: [0, 99, 100, 250, 1000, 99999].map((ms) => frameAt(r, ms)),
    thin: {
      frames: th.frames.length,
      ms: th.frames.map((f) => f.ms),
      t: th.t,
      T: th.T,
      st: th.frames.map((f) => f.st),
    },
    thin不要: thin(r, 100) === r,
    fit: { T: fit.T, t: fit.t },
    fit不要: fitTime(r, 1e9) === r,
    ノイズ: finish(
      { frames: [{ st: 0, say: '', ms: 5 }], iters: 0, dist: 0 },
      { ...d, none: true } as Data,
      [0, -1, 0, 1, 1, -1],
    ),
  };
};
scenes['core/bisectors'] = () => {
  const box = { x0: 0, y0: 0, x1: 1.6, y1: 1 };
  return {
    二つ: bisectors(
      [
        { x: 0.4, y: 0.5 },
        { x: 1.2, y: 0.5 },
      ],
      box,
    ),
    三つ: bisectors(
      [
        { x: 0.3, y: 0.3 },
        { x: 1.2, y: 0.3 },
        { x: 0.8, y: 0.8 },
      ],
      box,
    ),
    同じ位置: bisectors(
      [
        { x: 0.5, y: 0.5 },
        { x: 0.5, y: 0.5 },
      ],
      box,
    ),
    箱の外: bisectors(
      [
        { x: 3, y: 3 },
        { x: 4, y: 3 },
      ],
      box,
    ),
    一つ: bisectors([{ x: 1, y: 1 }], box),
  };
};

/* methods */
scenes['methods/一覧'] = () => ({
  FAMILIES,
  DEF_SEL,
  methods: METHODS.map(
    (m) =>
      `${m.id} ${m.name} ${m.g} [${m.keys}] ${m.auto ? 'auto ' : ''}${m.o} lim ${m.lim ?? '-'} refs ${m.refs.length} steps ${m.steps.length} leg ${m.leg.length}`,
  ),
  既定: findMethod('kmeans')?.name,
  なし: findMethod('xxx') ?? null,
});
scenes['methods/def 既定のパラメータ'] = () => {
  const d = makeData('moons', 120, 1);
  return Object.fromEntries(METHODS.map((m) => [m.id, m.def(ctxOf(d))]));
};
scenes['methods/methodOf 未知'] = () => {
  try {
    methodOf('nothing');
    return 'ok';
  } catch (e) {
    return (e as Error).message;
  }
};

/* algos: 全手法を同じデータで走らせる。prototype・hierarchy・distribution・graph・density・neural を通す */
scenes['algos/ALGOS の一覧と手法の一覧の対応'] = () => ({
  algos: Object.keys(ALGOS),
  手法にない: Object.keys(ALGOS).filter((k) => !findMethod(k)),
  実装にない: METHODS.filter((m) => !ALGOS[m.id]).map((m) => m.id),
});
for (const id of Object.keys(ALGOS)) {
  scenes[`algos/${id} 塊`] = () => {
    const d = makeData('blobs', 48, 1);
    return digest(runLimited(id, d, params(id, d)));
  };
}
/* 形のあるデータ（三日月・同心円・外れ値つき）で、性質の違う手法を走らせる */
const SHAPED = ['kmeans', 'single', 'dbscan', 'hdbscan', 'gmm', 'spectral', 'louvain'];
for (const [did, outlier] of [
  ['moons', 0],
  ['circles', 0],
  ['varied', 0.1],
] as const) {
  scenes[`algos/形のあるデータ ${did}${outlier ? ' 外れ値' : ''}`] = () => {
    const d = makeData(did as DataId, 48, 2, outlier);
    return Object.fromEntries(SHAPED.map((id) => [id, digest(runLimited(id, d, params(id, d, 2)))]));
  };
}
scenes['algos/seed を変える'] = () => {
  const d = makeData('blobs', 60, 1);
  return Object.fromEntries([1, 2, 7].map((s) => [s, digest(runLimited('kmeans', d, params('kmeans', d, s)))]));
};
scenes['algos/runLimited 点の抽出'] = () => {
  const d = makeData('moons', 90, 3);
  const r = runLimited('kmeans', d, params('kmeans', d), 30);
  const q = runLimited('single', d, params('single', d), 40);
  return {
    kmeans: { 要約: digest(r), full: r.full?.n, d: r.d.n, 最後のコマ: r.frames[r.frames.length - 1].all },
    single: { 要約: digest(q), d: q.d.n },
    上限内: runLimited('kmeans', d, params('kmeans', d), 500).full ?? null,
  };
};
scenes['algos/runLimited 手法の上限'] = () => {
  /* kmedoids の上限は 1000 点。ここでは呼び出し側の上限 0 で手法の上限だけを見る */
  const d = makeData('blobs', 45, 2);
  return digest(runLimited('kmedoids', d, params('kmedoids', d), 0));
};
scenes['algos/描いたデータ'] = () => {
  const b = makeData('blobs', 60, 6);
  const d = drawnData(Array.from(b.x), Array.from(b.y), Array.from(b.t));
  return Object.fromEntries(
    ['kmeans', 'ward', 'dbscan', 'gmm'].map((id) => [id, digest(runLimited(id, d, params(id, d)))]),
  );
};

/* prototype・distribution・graph・hierarchy の公開の関数 */
scenes['prototype/bic'] = () => {
  const d = makeData('blobs', 60, 1),
    all = range(60);
  const split = [all.filter((i) => d.t[i] === 0), all.filter((i) => d.t[i] !== 0)];
  return { 一つ: bic(d, all, [all]), 二つ: bic(d, all, split), 空の群: bic(d, all, [all, []]) };
};
scenes['distribution/digamma'] = () => [0.1, 0.5, 1, 2, 5, 10, 100].map((v) => [v, digamma(v)]);
scenes['graph/eigh'] = () => {
  const n = 5,
    A = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) A[i * n + j] = 1 / (1 + i + j) + (i === j ? i : 0);
  const { val, vec } = eigh(A, n);
  /* 固有ベクトルの符号は決まらないので、成分の二乗と固有値の方程式の残差で固定する */
  const res = Array.from({ length: n }, (_, k) => {
    let m = 0;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j < n; j++) s += A[i * n + j] * vec[j * n + k];
      m = Math.max(m, Math.abs(s - val[k] * vec[i * n + k]));
    }
    return m < 1e-9;
  });
  return {
    val,
    sq: Array.from(vec, (v) => v * v),
    残差が小さい: res,
    対角: eigh(Float64Array.from([3, 0, 0, 1]), 2).val,
  };
};
scenes['graph/prim'] = () => {
  const d = makeData('blobs', 12, 1);
  return { 木: prim(12, (a, b) => d2(d, a, b)), 一点: prim(1, () => 0), 二点: prim(2, () => 0.5) };
};
scenes['hierarchy/定数'] = () => ({ BRANCH });

export default scenes;
