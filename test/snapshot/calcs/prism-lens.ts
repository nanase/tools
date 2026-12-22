/**
 * prism-lens の計算の固定。color（波長の色・白色光の重み・符号化）・optics（材質の屈折率・部品の形・面・光線の追跡）・scenes（6 つの場面）。
 * 光線は種付きの乱数で出し、場面ごとに数千本を追って区間の数・強さ・スクリーンに当たった位置で固定する。
 * 部品の id は作った順で変わるので出力から外す。ctxbar・render・params・icons・steps は対象外
 */
import { mulberry32 } from '../../../src/lib/num/rng';
import { cssOf, enc, LUT, MEAN, mono, spec, weight } from '../../../src/lib/optics/spectral-color';
import {
  buildEdges,
  clone,
  DEFAULTS,
  type Edge,
  emit,
  focal,
  fresnel,
  geom,
  hitEdge,
  hits,
  isSource,
  knob,
  LAM_D,
  lensThick,
  MAT_KEYS,
  MATS,
  make,
  NAMES,
  ORDER,
  type Part,
  type PartType,
  pentaPts,
  type Ray,
  radius,
  revive,
  toLocal,
  toWorld,
  trace,
} from '../../../src/tools/prism-lens/optics';
import { SCENE_KEYS, SCENES } from '../../../src/tools/prism-lens/scenes';
import type { Scenes } from '../support';

const scenes: Scenes = {};

/** id は作った順で変わるので外す */
const noId = (p: Part): Omit<Part, 'id'> => {
  const { id: _id, ...rest } = p;
  return rest;
};
const TYPES = Object.keys(NAMES) as PartType[];

/* color */
scenes['color/spec と mono'] = () => ({
  MEAN,
  spec: [380, 400, 450, 500, 550, 600, 650, 700, 780, 0].map((l) => [l, spec(l)]),
  mono: [400, 450, 500, 550, 600, 650, 700].map((l) => [l, mono(l)]),
});
scenes['color/weight と enc と cssOf'] = () => ({
  白: [400, 450, 532.1, 550.13, 600, 700].map((l) => weight(l, true)),
  単色: [400, 532, 700].map((l) => weight(l, false)),
  同じ値の二回目: weight(550.13, true),
  enc: [-1, 0, 0.002, 0.0031308, 0.01, 0.2, 0.5, 1, 3].map(enc),
  cssOf: [400, 450, 500, 550, 600, 650, 700].map(cssOf),
  LUT,
});

/* 材質 */
scenes['optics/屈折率'] = () => ({
  LAM_D,
  材質: MAT_KEYS.map((k) => [k, MATS[k].sh, MATS[k].name, [400, 450, 500, LAM_D, 650, 700].map((l) => MATS[k].n(l))]),
});

/* 部品 */
scenes['optics/部品の既定値と並び'] = () => ({
  NAMES,
  ORDER,
  DEFAULTS,
  光源: TYPES.map((t) => [t, isSource(t)]),
  部品: TYPES.map((t) => noId(make(t, 10, -20, 30))),
});
scenes['optics/make と revive と clone'] = () => {
  const a = make('prism', 5, 6, 7, { apex: 45 }),
    b = clone(a, 100, -50);
  return {
    make: noId(a),
    clone: noId(b),
    idが違う: a.id !== b.id,
    revive: Object.fromEntries(
      (
        [
          ['通常', { t: 'convex', x: 3, y: 4, ang: 5, R: 300, mat: 'sf11' }],
          ['材質が不明', { t: 'plate', mat: 'xx' as 'bk7', w: 100 }],
          ['型が違う項目', { t: 'drop', r: '大きい' as unknown as number, x: Number.NaN, y: 9 }],
          ['種類が不明', { t: 'xx' as 'beam' }],
          ['空', {}],
        ] as [string, Partial<Part>][]
      ).map(([n, q]) => {
        const r = revive(q);
        return [n, r && noId(r)];
      }),
    ),
  };
};
scenes['optics/形 geom'] = () => {
  const out: Record<string, unknown> = {};
  for (const t of TYPES) {
    const g = geom(make(t)),
      円弧 = g.Cn.filter((c) => c).length;
    out[t] = {
      点数: g.P.length,
      円弧,
      closed: g.closed,
      kind: g.kind,
      kinds: g.kinds,
      P: g.P.flat(),
      半径: radius(make(t)),
    };
  }
  out['プリズム 頂角 30'] = geom(make('prism', 0, 0, 0, { apex: 30, size: 100 })).P.flat();
  out.ペンタの点 = pentaPts(100).flat();
  out['レンズの 厚さ'] = [
    ['convex', 220, 170],
    ['convex', 100, 300],
    ['concave', 220, 170],
  ].map(([t, R, D]) => lensThick({ t: t as 'convex', R: R as number, D: D as number }));
  return out;
};
scenes['optics/座標の変換と当たり判定'] = () => {
  const o = make('prism', 30, -10, 40);
  return {
    toWorld: [
      [0, 0],
      [10, 5],
      [-30, 20],
    ].map(([x, y]) => toWorld(o, x, y)),
    往復: [
      [12, 34],
      [-5, 7],
    ].map(([x, y]) => toLocal(o, ...toWorld(o, x, y))),
    knob: TYPES.map((t) => [t, knob(make(t, 0, 0, 20), 18)]),
    hits: TYPES.map((t) => [
      t,
      [
        [0, 0],
        [30, 10],
        [-80, 5],
        [0, 90],
        [200, 200],
      ].map(([x, y]) => hits(make(t, 0, 0, 0), x, y, 6)),
    ]),
  };
};
scenes['optics/焦点距離'] = () => ({
  凸: MAT_KEYS.map((k) => focal(make('convex', 0, 0, 0, { mat: k }))),
  凹: focal(make('concave')),
  凹面鏡: focal(make('cmirror', 0, 0, 0, { R: 500 })),
  半径違い: [100, 200, 400].map((R) => focal(make('convex', 0, 0, 0, { R, D: 80 }))),
});

/* 面と追跡 */
const edgeSummary = (e: Edge) => ({
  a: [e.ax, e.ay],
  b: [e.bx, e.by],
  n: [e.nx, e.ny],
  c: [e.cx, e.cy],
  sg: e.sg,
  kind: e.kind,
  mat: e.mat?.sh ?? null,
  s: [e.s0, e.s1],
  部品: e.obj.t,
});
scenes['optics/面 buildEdges'] = () => {
  const parts = [
    make('prism', 0, 0, 25),
    make('mirror', 100, 50, 10),
    make('convex', -120, 0, 0),
    make('beam', -300, 0, 0),
  ];
  const E = buildEdges(parts);
  return {
    本数: E.length,
    光源の面はなし: E.every((e) => !isSource(e.obj.t)),
    先頭: E.slice(0, 3).map(edgeSummary),
    鏡: E.filter((e) => e.kind === 'mirror').map(edgeSummary),
    円弧: edgeSummary(E.find((e) => !Number.isNaN(e.cx)) as Edge),
    左回り: buildEdges([make('plate', 0, 0, 0, { w: 100, h: 20 })]).map((e) => [e.nx, e.ny]),
  };
};
scenes['optics/hitEdge と fresnel'] = () => {
  const E = buildEdges([make('plate', 0, 0, 0, { w: 100, h: 40 }), make('screen', 80, 0, 0, { L: 100 })]);
  const h = (ox: number, oy: number, dx: number, dy: number) => {
    const r = hitEdge(E, ox, oy, dx, dy);
    return r && { t: r.t, s: r.s, kind: r.e.kind, 部品: r.e.obj.t };
  };
  return {
    横から: h(-200, 0, 1, 0),
    斜め: h(-200, -30, 1, 0.3),
    平行: h(-200, 100, 1, 0),
    外へ: h(200, 0, 1, 0),
    上から: h(0, -100, 0, 1),
    fresnel: [
      [1, 1.5, 1, 1],
      [1, 1.5, 0.7, 0.4],
      [1, 1.5, 0.1, 0.05],
      [1.5, 1, 0.9, 0.8],
      [1, 2.4, 0.5, 0.2],
    ].map(([a, b, c, d]) => fresnel(a, b, c, d)),
  };
};

/** 光線を追った結果のまとめ */
function run(parts: Part[], N: number, partial: boolean, seed: number) {
  const rand = mulberry32(seed),
    E = buildEdges(parts);
  let rays: Ray[] = [];
  for (const o of parts) if (isSource(o.t)) rays.push(...emit(o, N, 1, rand, (l, w) => weight(l, w)));
  const n0 = rays.length,
    head = rays.slice(0, 3).map((r) => ({ x: r.x, y: r.y, dx: r.dx, dy: r.dy, lam: r.lam, I: r.I, w: r.w }));
  const xs: number[] = [],
    ys: number[] = [],
    Is: number[] = [],
    depth: number[] = [];
  const hit: Record<string, number[]> = {};
  trace(rays, E, {
    partial,
    rand,
    seg: (r, x1, y1) => {
      xs.push(x1);
      ys.push(y1);
      Is.push(r.I);
      depth.push(r.depth);
    },
    screen: (e, s, r) => {
      const k = `${e.obj.t}${e.obj.id - parts[0].id}`;
      const bins = hit[k] ?? new Array<number>(10).fill(0);
      bins[Math.min(9, Math.floor(s * 10))] += r.I;
      hit[k] = bins;
    },
  });
  rays = [];
  return {
    N,
    光線: n0,
    先頭: head,
    区間: xs.length,
    x: Float64Array.from(xs.map((v) => Math.max(-1e4, Math.min(1e4, v)))),
    y: Float64Array.from(ys.map((v) => Math.max(-1e4, Math.min(1e4, v)))),
    I: Float64Array.from(Is),
    深さ: Math.max(0, ...depth),
    強さの合計: Is.reduce((a, b) => a + b, 0),
    スクリーン: Object.values(hit),
  };
}
scenes['optics/emit と trace 部品ごと'] = () => ({
  平行光とガラス板: run([make('beam', -200, 0, 0, { w: 40 }), make('plate', 0, 0, 0, { w: 200, h: 60 })], 300, true, 1),
  レーザーとレンズ: run(
    [make('laser', -300, 20, -3, { lam: 635 }), make('convex', -50, 0, 0), make('screen', 250, 0, 0, { L: 200 })],
    300,
    false,
    2,
  ),
  点光源と平面鏡: run([make('lamp', -100, 0, 0), make('mirror', 100, 0, 15, { L: 200 })], 400, true, 3),
  ハーフミラー: run(
    [make('beam', -200, 0, 0, { w: 30 }), make('half', 0, 0, 30, { L: 150 }), make('screen', 120, 0, 0)],
    300,
    true,
    4,
  ),
  ペンタプリズム: run([make('beam', -200, 0, 0, { w: 30 }), make('penta', 0, 0, 0, { size: 100 })], 300, true, 5),
  半円レンズと凹レンズ: run(
    [make('beam', -300, 0, 0, { w: 60 }), make('concave', -100, 0, 0), make('semi', 100, 0, 0)],
    300,
    false,
    6,
  ),
  部分反射の違い: [true, false].map((p) => {
    const r = run([make('beam', -200, 0, 20, { w: 40 }), make('prism', 0, 0, 0)], 300, p, 7);
    return { 部分反射: p, 区間: r.区間, 強さの合計: r.強さの合計, 深さ: r.深さ };
  }),
});

/* scenes */
scenes['scenes/場面の一覧'] = () => ({
  SCENE_KEYS,
  場面: SCENE_KEYS.map((k) => {
    const S = SCENES[k],
      parts = S.make();
    return { k, name: S.name, cap: S.cap, ev: S.ev, 部品: parts.map(noId) };
  }),
});
for (const k of SCENE_KEYS) {
  scenes[`scenes/${k} の光線`] = () => run(SCENES[k].make(), 1500, true, 11);
}

export default scenes;
