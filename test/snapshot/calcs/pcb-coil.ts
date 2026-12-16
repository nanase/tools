/**
 * pcb-coil の計算の固定。coil（形・うずまきの中心線・インダクタンス 3 式・交流の量・E24）・
 * layers（多層の結合・直列と並列の合成・層間の容量と自己共振）・design（条件から探す）・
 * plot（コイルの図・周波数特性・立体の図の SVG 文字列）。
 * 対象外は client.ts（DOM と入力）・params.ts と theory.ts（入力の定義と解説）・math.ts（MathML の文字列）
 */

import {
  ac,
  C0,
  calc,
  type Dims,
  dIn,
  fRes,
  fSkin,
  fTenth,
  MU0,
  NMAX,
  nearE24,
  nGeo,
  nMax,
  type Pt,
  polyLen,
  RHO_CU,
  SHAPES,
  type Shape,
  shapeOf,
  spiral,
} from '../../../src/tools/pcb-coil/coil';
import { type Cand, type Cond, dropDb, extentOf, qMax, search, widths } from '../../../src/tools/pcb-coil/design';
import {
  type Conn,
  calcStack,
  coupling,
  EPS0,
  ER_FR4,
  ellipKE,
  eqR,
  fSrf,
  gapsText,
  LAYERS,
  layerDist,
  loopL,
  loopM,
  multi,
  STACKS,
  type Stack,
  stackFor,
  stackOf,
  turnRadii,
} from '../../../src/tools/pcb-coil/layers';
import { MMS } from '../../../src/tools/pcb-coil/params';
import {
  coil3d,
  divOf,
  F0,
  F1,
  figPlot,
  frGrid,
  frPlot,
  frRead,
  LX,
  layerPaths,
  symAxis,
  thickScale,
  XF,
} from '../../../src/tools/pcb-coil/plot';
import { type Scenes, str, strTol } from '../support';

const X0: Dims = { n: 5, dout: 40, w: 0.5, s: 0.5, t: 35 };
const F = 13.56e6;
/** 長さの単位の都合で入る極小の値は丸め誤差なので、見えない値にそろえる */
const sh = (v: string): Shape => shapeOf(v);
/** 点列の要約（個数・長さ・先頭・末尾・最も外側） */
const ptsOf = (P: readonly Pt[]) => ({
  数: P.length,
  長さ: polyLen(P),
  先頭: P[0],
  末尾: P[P.length - 1],
  最大半径: Math.max(...P.map((q) => Math.hypot(q[0], q[1]))),
  最小半径: Math.min(...P.map((q) => Math.hypot(q[0], q[1]))),
});
/** 計算結果のうち数の値だけを取る（NaN は文字にして残す） */
const flat = (g: object): Record<string, number | string> =>
  Object.fromEntries(
    Object.entries(g)
      .filter(([, v]) => typeof v === 'number' || typeof v === 'string')
      .map(([k, v]) => [k, typeof v === 'number' && Number.isNaN(v) ? 'NaN' : v]),
  );

const scenes: Scenes = {};

/* coil */
scenes['coil/定数と形'] = () => ({
  MU0,
  RHO_CU,
  C0,
  NMAX,
  SHAPES,
  shapeOf: ['sq', 'hex', 'oct', 'cir', 'nothing'].map((v) => shapeOf(v).v),
});
scenes['coil/dIn・nGeo・nMax'] = () => ({
  dIn: [dIn(1, 40, 0.5, 0.5), dIn(5, 40, 0.5, 0.5), dIn(20, 40, 0.5, 0.5), dIn(40, 40, 0.5, 0.5)],
  nGeo: [
    [40, 0.5, 0.5],
    [10, 0.5, 0.5],
    [10, 5, 5],
    [1, 0.5, 0.5],
    [200, 0.05, 0.05],
    [3, 2, 2],
  ].map(([d, w, s]) => nGeo(d, w, s)),
  nMax: [
    [40, 0.5, 0.5],
    [200, 0.05, 0.05],
    [10, 5, 5],
  ].map(([d, w, s]) => nMax(d, w, s)),
});
scenes['coil/spiral'] = () =>
  Object.fromEntries(
    SHAPES.flatMap((s) => [1, 3, 7].map((n) => [`${s.v} n${n}`, ptsOf(spiral(s.k, n, 20 - 0.25, 1))] as const)),
  );
scenes['coil/spiral 頂点'] = () => ({
  正方形: spiral(4, 2, 10, 2),
  六角形: spiral(6, 1, 10, 2),
  円の始まり: spiral(0, 1, 10, 2).slice(0, 4),
  円の1周: spiral(0, 1, 10, 2).filter((_, i) => i % 45 === 0),
});
scenes['coil/polyLen'] = () => ({
  空: polyLen([]),
  一点: polyLen([[1, 2]]),
  折れ線: polyLen([
    [0, 0],
    [3, 4],
    [3, 0],
  ]),
});
scenes['coil/calc 形ごと'] = () => Object.fromEntries(SHAPES.map((s) => [s.v, flat(calc(s, X0, F))]));
scenes['coil/calc 入力を変える'] = () => ({
  巻数1: flat(calc(sh('sq'), { ...X0, n: 1 }, F)),
  巻数最大: flat(calc(sh('hex'), { n: 20, dout: 30, w: 0.3, s: 0.3, t: 35 }, F)),
  細い配線: flat(calc(sh('oct'), { n: 10, dout: 20, w: 0.1, s: 0.1, t: 18 }, 1e6)),
  厚い銅箔: flat(calc(sh('cir'), { ...X0, t: 210 }, 1e5)),
  高い周波数: flat(calc(sh('sq'), X0, 1e9)),
  低い周波数: flat(calc(sh('sq'), X0, 1e3)),
});
scenes['coil/ac'] = () => ({
  周波数: [1e3, 1e5, 1e6, 13.56e6, 1e8].map((f) => ac(f, 1e-6, 0.5, 5e-4, 35e-6)),
  抵抗の倍率: ac(13.56e6, 1e-6, 0.5, 5e-4, 35e-6, 0.5),
});
scenes['coil/nearE24・fRes・fSkin・fTenth'] = () => ({
  nearE24: [1e-12, 4.7e-12, 5e-12, 6.5e-11, 1.23e-9, 4.4e-8, 9.9e-6].map(nearE24),
  fRes: [fRes(1e-6, 1e-10), fRes(4.7e-6, 1e-11), fRes(1e-9, 1e-12)],
  fSkin: [5e-6, 35e-6, 70e-6, 210e-6].map(fSkin),
  fTenth: [0.01, 0.5, 2, 10].map(fTenth),
});

/* layers */
scenes['layers/基板の構成'] = () => ({
  EPS0,
  ER_FR4,
  LAYERS,
  STACKS,
  stackOf: ['1', '4-16', '6-16', 'nothing'].map((v) => stackOf(v).v),
  stackFor: [1, 2, 4, 6, 3, 8].map((n) => stackFor(n).v),
  gapsText: STACKS.map(gapsText),
});
scenes['layers/ellipKE・loopM・loopL'] = () => ({
  ellipKE: [0, 0.1, 0.5, 0.9, 0.99, 0.999999].map(ellipKE),
  loopM: [
    [10e-3, 10e-3, 1e-3],
    [10e-3, 20e-3, 1.6e-3],
    [5e-3, 5e-3, 1e-4],
    [10e-3, 11e-3, 0],
    [1e-3, 20e-3, 5e-3],
  ].map(([a, b, h]) => loopM(a, b, h)),
  loopL: [
    [10e-3, 0.5e-3, 35e-6],
    [1e-3, 0.1e-3, 18e-6],
    [50e-3, 2e-3, 70e-6],
  ].map(([r, w, t]) => loopL(r, w, t)),
});
scenes['layers/eqR・turnRadii・layerDist'] = () => ({
  eqR: [0, 4, 6, 8].map((k) => eqR(k, 10e-3)),
  turnRadii: SHAPES.map((s) => turnRadii(s.k, 5, 40e-3, 0.5e-3, 0.5e-3)),
  layerDist: [
    layerDist(stackOf('4-16'), 0, 1, 35e-6),
    layerDist(stackOf('4-16'), 0, 3, 35e-6),
    layerDist(stackOf('4-16'), 3, 0, 35e-6),
    layerDist(stackOf('6-16'), 1, 4, 18e-6),
    layerDist(stackOf('1'), 0, 0, 35e-6),
  ],
});
scenes['layers/coupling'] = () => {
  const R = turnRadii(4, 5, 40e-3, 0.5e-3, 0.5e-3);
  return [0.2e-3, 0.7e-3, 1.6e-3, 5e-3, 20e-3].map((h) => coupling(R, 0.5e-3, 35e-6, h));
};
scenes['layers/multi'] = () => {
  const kh = (h: number) => Math.exp(-h * 400);
  const out: Record<string, unknown> = {};
  for (const st of STACKS)
    for (const conn of ['ser', 'par'] as const) out[`${st.v} ${conn}`] = multi(st, conn, kh, 0.5e-3, 35e-6, 0.8);
  out.誘電率を変える = multi(stackOf('2-16'), 'ser', kh, 0.5e-3, 35e-6, 0.8, 2);
  return out;
};
scenes['layers/fSrf'] = () => [fSrf(1e-6, 1e-12), fSrf(1e-6, 0), fSrf(1e-3, 1e-9), fSrf(1e-6, -1)];
scenes['layers/calcStack 1 層は calc と同じ'] = () => {
  const one = stackOf('1');
  return Object.fromEntries(
    SHAPES.map((s) => [
      s.v,
      { 同じL: calcStack(s, X0, F, one, 'ser').L === calc(s, X0, F).L, g: flat(calcStack(s, X0, F, one, 'ser')) },
    ]),
  );
};
scenes['layers/calcStack 多層'] = () => {
  const out: Record<string, unknown> = {};
  for (const st of STACKS.filter((x) => x.n > 1))
    for (const conn of ['ser', 'par'] as Conn[]) {
      const g = calcStack(sh('sq'), X0, F, st, conn);
      out[`${st.v} ${conn}`] = [g.L, g.Lmw, g.len, g.rdc, g.rk, g.rac, g.q, g.cp, g.cSum, g.srf, g.na, ...g.k];
    }
  return out;
};
scenes['layers/calcStack 形ごと'] = () =>
  Object.fromEntries(
    SHAPES.map((s) => [s.v, flat(calcStack(s, { ...X0, n: 8, dout: 30 }, 1e6, stackOf('4-16'), 'ser'))]),
  );

/* design */
const COND: Cond = {
  f: 13.56e6,
  st: stackOf('1'),
  conn: 'ser',
  t: 35,
  dmax: 40,
  wmin: 0.3,
  smin: 0.3,
  band: 0,
  rmin: 0,
  rmax: 0,
};
const candOf = (c: Cand) => ({
  形: c.sh.v,
  dout: c.dout,
  n: c.n,
  w: c.w,
  s: c.s,
  L: c.g.L,
  rac: c.g.rac,
  rTot: c.rTot,
  rAdd: c.rAdd,
  q: c.q,
  h1: c.h1,
  ce: c.ce,
  fe: c.fe,
  edge: Number.isNaN(c.edge) ? 'NaN' : c.edge,
});
scenes['design/qMax・dropDb・extentOf'] = () => ({
  qMax: [0, -1, 1, 5, 10, 50].map(qMax),
  dropDb: [
    [10, 1.01],
    [10, 0.99],
    [50, 1.05],
    [1, 2],
    [100, 1],
  ].map(([q, a]) => dropDb(q, a)),
  extentOf: SHAPES.map(extentOf),
});
scenes['design/widths'] = () => ({
  既定: widths(0.2, 40),
  細い: widths(0.05, 40),
  小さい基板: widths(0.2, 3),
  最小が大きい: widths(2, 40),
  MMS: MMS.length,
});
scenes['design/search 片面'] = () => search(COND, 6).map(candOf);
scenes['design/search 帯域と抵抗の条件'] = () => ({
  帯域あり: search({ ...COND, band: 5, rmin: 1, rmax: 30 }, 4).map(candOf),
  条件が厳しく候補なし: search({ ...COND, rmax: 0.001, rmin: 0.0005 }, 4).length,
});
scenes['design/search 多層'] = () => {
  const c: Cond = { ...COND, st: stackOf('2-16'), conn: 'ser', dmax: 30, f: 1e6, wmin: 0.5, smin: 0.5 };
  return {
    直列2層: search(c, 4).map(candOf),
    並列2層: search({ ...c, conn: 'par' }, 4).map(candOf),
  };
};

/* plot */
const figArgs = (s: Shape, n: number, dout: number, w: number, sp: number) => ({
  sh: s,
  n,
  dout,
  din: dIn(n, dout, w, sp),
  w,
  s: sp,
});
scenes['plot/figPlot'] = () =>
  Object.fromEntries(
    SHAPES.map((s) => {
      const r = figPlot(figArgs(s, 5, 40, 0.5, 0.5));
      return [s.v, { ...r, coil: str(r.coil), pads: str(r.pads), dim: strTol(r.dim) }];
    }),
  );
scenes['plot/figPlot 寸法を変える'] = () => {
  const run = (s: Shape, n: number, d: number, w: number, sp: number) => {
    const r = figPlot(figArgs(s, n, d, w, sp));
    return { dv: r.dv, width: r.width, label: r.label, dim: strTol(r.dim), 点の数: r.coil.split('L').length };
  };
  return {
    小さい: run(sh('sq'), 3, 2, 0.1, 0.1),
    大きい: run(sh('cir'), 30, 200, 2, 2),
    内径なし: run(sh('hex'), 20, 20, 0.5, 0.5),
    一巻き: run(sh('oct'), 1, 10, 1, 1),
    細い線: run(sh('sq'), 5, 200, 0.05, 0.05),
  };
};
scenes['plot/周波数軸'] = () => ({
  F0,
  F1,
  LX: [1e3, 1e4, 1e6, 13.56e6, 1e8].map(LX),
  XF: [0, 100, 200, 300, 400].map(XF),
  往復: [2e3, 5e5, 7e7].map((f) => XF(LX(f))),
  divOf: [0.001, 0.3, 1, 6, 6.1, 12, 59, 1e5, 1e9].map(divOf),
});
scenes['plot/frGrid'] = () => str(frGrid());
const frOf = (s: Shape, x: Dims, f: number, st?: Stack, conn: Conn = 'ser') => {
  const g = st ? calcStack(s, x, f, st, conn) : calc(s, x, f);
  const r = frPlot(g);
  return {
    qd: r.qd,
    rd: r.rd,
    label: r.label,
    q: str(r.q),
    qOver: str(r.qOver),
    r: str(r.r),
    rOver: str(r.rOver),
    lambda: r.lambda,
    srf: r.srf,
    fLine: r.fLine,
    skin: r.skin,
    axes: str(r.axes),
  };
};
scenes['plot/frPlot'] = () => ({
  正方形: frOf(sh('sq'), X0, F),
  円: frOf(sh('cir'), { ...X0, n: 10, dout: 20 }, 1e6),
  小さいコイル: frOf(sh('hex'), { n: 2, dout: 5, w: 0.2, s: 0.2, t: 18 }, 1e8),
  大きいコイル: frOf(sh('oct'), { n: 30, dout: 150, w: 1, s: 1, t: 70 }, 1e4),
  多層の自己共振: frOf(sh('sq'), { ...X0, n: 15, dout: 60 }, 1e6, stackOf('2-08'), 'ser'),
});
scenes['plot/frRead'] = () => {
  const g = calc(sh('sq'), X0, F);
  const row = (x: number | null) => {
    const r = frRead(g, x);
    return { f: r.f, q: r.a.q, rac: r.a.rac, html: r.html };
  };
  return { f: row(null), 左端: row(0), 中: row(200), 右端: row(400) };
};
scenes['plot/symAxis'] = () => ({
  円: [
    [1, 0],
    [0, 1],
    [-1, -1],
    [0.3, -0.8],
  ].map(([x, y]) => symAxis(0, [x, y])),
  正方形: [
    [1, 0.1],
    [0.1, 1],
    [-1, 0.2],
    [-0.2, -1],
    [1, 1],
    [-1, 1],
  ].map(([x, y]) => symAxis(4, [x, y])),
  六角形: [
    [1, 0.1],
    [0.1, 1],
    [-1, 0.2],
    [0.5, -1],
  ].map(([x, y]) => symAxis(6, [x, y])),
  八角形: [
    [1, 0.1],
    [0.1, 1],
    [-1, 0.2],
    [0.5, -1],
  ].map(([x, y]) => symAxis(8, [x, y])),
});
scenes['plot/layerPaths'] = () => {
  const out: Record<string, unknown> = {};
  for (const s of SHAPES) {
    const P = spiral(s.k, 2, 9.75, 1).filter((_, i, a) => s.k !== 0 || i % 12 === 0 || i === a.length - 1);
    for (const [nl, conn] of [
      [1, 'ser'],
      [2, 'ser'],
      [4, 'ser'],
      [6, 'ser'],
      [4, 'par'],
    ] as [number, Conn][]) {
      const r = layerPaths(P, nl, conn, s.k, 1);
      out[`${s.v} ${nl}${conn}`] = {
        層: r.paths.map((p) => p.length),
        始点: r.paths[nl - 1][0],
        vias: r.vias.map((v) => `${v.a}-${v.b}`),
      };
    }
  }
  return out;
};
scenes['plot/thickScale'] = () => [1, 5, 10, 20, 40, 100, 200].map(thickScale);
const view = (s: Shape, st: Stack, conn: Conn, az: number, el: number, zoom = 1, n = 4, dout = 20) => {
  const r = coil3d({ sh: s, n, dout, w: 0.5, s: 0.5, st, conn, az, el, zoom });
  return { label: r.label, svg: str(r.svg), 長さ: r.svg.length };
};
scenes['plot/coil3d 形ごと'] = () =>
  Object.fromEntries(SHAPES.map((s) => [s.v, view(s, stackOf('4-16'), 'ser', 0.6, 0.5)]));
scenes['plot/coil3d 層と向き'] = () => ({
  片面上から: view(sh('sq'), stackOf('1'), 'ser', 0.6, 0.8),
  片面下から: view(sh('sq'), stackOf('1'), 'ser', 0.6, -0.8),
  片面真上: view(sh('sq'), stackOf('1'), 'ser', 0, Math.PI / 2),
  二層直列: view(sh('hex'), stackOf('2-16'), 'ser', 1, 0.4),
  二層並列: view(sh('hex'), stackOf('2-16'), 'par', 1, 0.4),
  六層下から: view(sh('oct'), stackOf('6-16'), 'ser', -1, -0.4),
  四層並列: view(sh('cir'), stackOf('4-10'), 'par', 2.5, 0.2),
  拡大: view(sh('sq'), stackOf('2-10'), 'ser', 0.3, 0.3, 2),
  大きい基板: view(sh('sq'), stackOf('4-16'), 'ser', 0.3, 0.3, 1, 10, 120),
});

export default scenes;
