/**
 * pole-zero の計算の固定。pz（多項式の係数・周波数特性・最大の利得・安定判定・双2次の縦続・インパルス応答・極の共振）・
 * plot（z 平面と周波数特性の SVG 文字列）・math（距離と角度の式と伝達関数の MathML 文字列）。
 * 対象外は audio.ts と worklet.ts（試聴の音）・client.ts（DOM）・params.ts（入力の定義）・theory.ts（解説）
 */

import { polyMul as conv } from '../../../src/lib/dsp/poly';
import { geoMath, mdeg, mnum, sosMath, tfMath } from '../../../src/tools/pole-zero/math';
import {
  type FrAxis,
  frAxis,
  frPlot,
  frWs,
  labels,
  plane,
  planeCursor,
  planeGrid,
  planePts,
  VIEWS,
  viewOf,
  ZS,
} from '../../../src/tools/pole-zero/plot';
import {
  ang,
  at,
  coefs,
  curves,
  deg,
  EPS,
  expand,
  factor,
  freeSpot,
  gainOf,
  impulse,
  LN2DB,
  order,
  type Pt,
  peak,
  polar,
  rad,
  resOf,
  type Spot,
  sos,
  sosPoly,
  stability,
  vectors,
  wrap,
} from '../../../src/tools/pole-zero/pz';
import { type Scenes, str } from '../support';

const withId = (s: readonly Spot[]): Pt[] => s.map((p, i) => ({ ...p, id: i + 1 }));
const z = (re: number, im = 0): Spot => ({ k: 'z', re, im });
const p = (re: number, im = 0): Spot => ({ k: 'p', re, im });
const P = polar;

/** 代表の配置 */
const SETS: Record<string, Spot[]> = {
  低域通過: [z(-1), z(-1), P('p', 0.8, Math.PI / 3)],
  共振器: [z(1), z(-1), P('p', 0.98, 0.3 * Math.PI)],
  ノッチ: [P('z', 1, 0.4 * Math.PI), P('p', 0.95, 0.4 * Math.PI)],
  不安定: [z(0.5), p(1.2), P('p', 0.7, 1)],
  安定限界: [P('p', 1, 0.5 * Math.PI), z(0)],
  極が多い: [p(0.5), p(-0.3), p(0.9), z(0.2)],
  零点が多い: [z(-1), z(1), z(0.5), P('z', 0.8, 1), p(0.6)],
  高次: [P('z', 1, 0.9 * Math.PI), P('z', 0.9, 2.5), P('p', 0.9, 0.5), P('p', 0.85, 1.2), P('p', 0.8, 1.9), p(0.4)],
  空: [],
};

/** 図の組み立てで代表にする配置 */
const PICK = ['共振器', 'ノッチ', '不安定', '極が多い', '空'];
const only = <T>(r: Record<string, T>): [string, T][] => PICK.map((k) => [k, r[k]]);

const scenes: Scenes = {};

/* pz: 点 */
scenes['pz/点の基本'] = () => ({
  EPS,
  LN2DB,
  deg: [deg(z(0.5)), deg(p(0.3, 0.4)), deg(p(0.3, -0.4))],
  order: Object.fromEntries(Object.entries(SETS).map(([k, s]) => [k, [order(s, 'p'), order(s, 'z')]])),
  rad: [rad(p(3, 4)), rad(p(0)), rad(p(-1, 0))],
  ang: [ang(p(1, 1)), ang(p(-1, 0)), ang(p(0, 1)), ang(p(1, 0))],
  wrap: [0, 1, 3.2, Math.PI, -Math.PI, 4, -4, 7, 100].map(wrap),
});
scenes['pz/polar'] = () => ({
  通常: P('p', 0.9, Math.PI / 4),
  実軸: P('z', 0.5, 0),
  実軸の負: P('z', 0.5, Math.PI),
  虚軸: P('p', 0.5, Math.PI / 2),
  範囲外の角度: [P('p', 1, -1), P('p', 1, 4)],
  半径0: P('z', 0, 1),
  半径が負: P('p', -0.5, 1),
});
scenes['pz/多項式'] = () => ({
  conv: [conv([1], [1, 2]), conv([1, 2, 3], [4, 5]), conv([1, -1], [1, 1])],
  factor: [factor(z(0.5)), factor(p(0.3, 0.4)), factor(z(0, 0)), factor(p(-0.6, 0.8))],
  expand: Object.fromEntries(Object.entries(SETS).map(([k, s]) => [k, [expand(s, 'p'), expand(s, 'z')]])),
});
scenes['pz/coefs'] = () => Object.fromEntries(Object.entries(SETS).map(([k, s]) => [k, [coefs(s, 1), coefs(s, 0.25)]]));

/* pz: 周波数特性 */
scenes['pz/at'] = () =>
  Object.fromEntries(only(SETS).map(([k, s]) => [k, [0.001, 0.3, 1, 2, 3.1].map((w) => at(s, w))]));
scenes['pz/at 零点の上'] = () => ({
  零点の上: at([z(1)], 0),
  極の上: at([p(1)], 0),
  単位円の上の零点: at([P('z', 1, Math.PI / 2)], Math.PI / 2),
});
scenes['pz/vectors'] = () => {
  const out: Record<string, unknown> = {};
  for (const [k, s] of only(SETS))
    out[k] = [0, 0.7, Math.PI].map((w) =>
      vectors(withId(s), w).map(
        (v) =>
          `${v.k}${v.id ?? '-'}${v.conj ? 'c' : ''}x${v.n} ${v.re.toFixed(4)} ${v.im.toFixed(4)} d${v.d.toFixed(5)} φ${v.phi.toFixed(5)}`,
      ),
    );
  return out;
};
scenes['pz/curves'] = () => {
  const ws = Float64Array.from({ length: 33 }, (_, i) => 0.01 + (i * (Math.PI - 0.02)) / 32);
  return Object.fromEntries(only(SETS).map(([k, s]) => [k, curves(s, ws, 0.5)]));
};
scenes['pz/peak と gainOf'] = () =>
  Object.fromEntries(
    Object.entries(SETS).map(([k, s]) => {
      const pk = peak(s);
      /* 単位円の上の極では、最大の利得が丸め誤差で決まる巨大な値になる（∞にならない）ので、巨大かどうかだけを残す */
      if (k === '安定限界') return [k, { 巨大: pk.lm > 20, w: pk.w, one: gainOf(s, 'one'), dc: gainOf(s, 'dc') }];
      /* 山が直流にあると、その周波数は丸め誤差で 1e-9 前後に散る。1e-6 rad 未満は 0 とみなす */
      const shown = { ...pk, w: Math.abs(pk.w) < 1e-6 ? 0 : pk.w };
      return [
        k,
        {
          pk: shown,
          one: gainOf(s, 'one'),
          peak: gainOf(s, 'peak', pk),
          dc: gainOf(s, 'dc'),
          peak再計算: gainOf(s, 'peak'),
        },
      ];
    }),
  );
scenes['pz/stability'] = () => Object.fromEntries(Object.entries(SETS).map(([k, s]) => [k, stability(s)]));
scenes['pz/resOf'] = () => ({
  点: [p(0.9, 0.3), P('p', 0.99, 1), P('p', 1, 1), P('p', 1.1, 1), p(0.5), p(0), p(-0.5, 0.2), P('p', 0.5, 0.01)].map(
    (q) => resOf(q, 48000),
  ),
  標本化周波数: [8000, 44100].map((fs) => resOf(P('p', 0.95, 0.8), fs)),
});

/* pz: 双2次の縦続とインパルス応答 */
scenes['pz/sos'] = () =>
  Object.fromEntries(
    Object.entries(SETS).map(([k, s]) => {
      const S = sos(s, 0.5);
      return [k, { S, 掛け合わせ: sosPoly(S), 係数: coefs(s, 0.5) }];
    }),
  );
scenes['pz/impulse'] = () => ({
  ...Object.fromEntries(Object.entries(SETS).map(([k, s]) => [k, impulse(sos(s, 1), 24)])),
  長い応答: impulse(sos(SETS.共振器, 1), 400),
  発散: impulse(sos([p(1.5), p(-1.2), P('p', 1.4, 0.4)], 1), 600),
  空の長さ: impulse(sos(SETS.空, 1), 0),
});
scenes['pz/freeSpot'] = () => ({
  空: [freeSpot([], 'p'), freeSpot([], 'z')],
  詰まっている: freeSpot(
    [P('p', 0.5, Math.PI / 2), P('p', 0.5, Math.PI / 3), P('p', 0.5, (2 * Math.PI) / 3), P('p', 0.5, Math.PI / 6)],
    'p',
  ),
  全部詰まる: freeSpot(
    [0.5, 0.75, 0.3].flatMap((r) =>
      [90, 60, 120, 30, 150, 75, 105, 45, 135, 15, 165].map((d) => P('z', r, (d * Math.PI) / 180)),
    ),
    'z',
  ),
  低域通過: [freeSpot(SETS.低域通過, 'p'), freeSpot(SETS.低域通過, 'z')],
});

/* plot */
scenes['plot/z 平面の座標'] = () => ({
  ZS,
  VIEWS,
  viewOf: Object.fromEntries(Object.entries(SETS).map(([k, s]) => [k, viewOf(withId(s))])),
  viewOf境: [1.4, 1.41, 2.4, 2.41, 4.4, 9].map((r) => viewOf([{ id: 1, k: 'p', re: r, im: 0 }])),
  plane: VIEWS.map((v) => {
    const q = plane(v);
    return { s: q.s, x: [q.x(0), q.x(1), q.x(-v)], y: [q.y(0), q.y(1)], 戻す: [q.re(q.x(0.3)), q.im(q.y(-0.7))] };
  }),
});
scenes['plot/planeGrid'] = () => Object.fromEntries(VIEWS.map((v) => [v, str(planeGrid(plane(v), (d) => `${d}°`))]));
scenes['plot/labels'] = () => ({
  低域通過: [...labels(withId(SETS.低域通過))],
  高次: [...labels(withId(SETS.高次))],
  空: [...labels([])],
});
scenes['plot/planePts'] = () =>
  Object.fromEntries(
    Object.entries(SETS).map(([k, s]) => {
      const pts = withId(s);
      return [
        k,
        { 未選択: str(planePts(plane(viewOf(pts)), pts, null)), 選択: str(planePts(plane(viewOf(pts)), pts, 2)) },
      ];
    }),
  );
scenes['plot/planePts 全文'] = () => {
  const pts = withId(SETS.不安定);
  return planePts(plane(viewOf(pts)), pts, 1);
};
scenes['plot/planeCursor'] = () =>
  Object.fromEntries(
    only(SETS).map(([k, s]) => {
      const pts = withId(s),
        pl = plane(viewOf(pts));
      return [
        k,
        [0, 0.04, 1, Math.PI].map((w) => {
          const c = planeCursor(pl, pts, w);
          return str(c.lines + c.dot);
        }),
      ];
    }),
  );
scenes['plot/planeCursor 全文'] = () => {
  const pts = withId(SETS.低域通過);
  return planeCursor(plane(viewOf(pts)), pts, 0.9);
};
const axes: [string, FrAxis][] = [
  ['線形 48k', frAxis(true, 48000)],
  ['対数 48k', frAxis(false, 48000)],
  ['対数 8k', frAxis(false, 8000)],
];
scenes['plot/周波数軸'] = () =>
  Object.fromEntries(
    axes.map(([k, a]) => [
      k,
      {
        w0: a.w0,
        X: [0.1, 1, 3].map(a.X),
        W: [0, 100, 400].map(a.W),
        往復: [0.5, 2].map((w) => a.W(a.X(w))),
        ws: frWs(a, 33),
      },
    ]),
  );
scenes['plot/frPlot'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, ax] of axes.filter(([n]) => n !== '対数 48k'))
    for (const [k, s] of only(SETS).filter(([n]) => n !== '極が多い')) {
      const ws = frWs(ax, 65),
        c = curves(s, ws, 1);
      for (const ch2 of ['ph', 'gd'] as const) {
        const r = frPlot({ ax, ws, c, bot: -60, ch2 });
        out[`${name} ${k} ${ch2}`] = {
          dv: r.dv,
          dv2: r.dv2,
          grid: str(r.grid),
          mag: str(r.mag),
          ch2: str(r.ch2),
          axes: str(r.axes),
        };
      }
    }
  return out;
};
scenes['plot/frPlot 下端と利得'] = () => {
  const ax = frAxis(true, 48000),
    ws = frWs(ax, 65);
  const run = (bot: number, g: number) => {
    const r = frPlot({ ax, ws, c: curves(SETS.共振器, ws, g), bot, ch2: 'ph' });
    return { dv: r.dv, dv2: r.dv2, axes: str(r.axes) };
  };
  return {
    下端60: run(-60, 1),
    下端20: run(-20, 1),
    利得大: run(-60, 1000),
    利得小: run(-60, 1e-4),
    下端が上: run(40, 1),
  };
};
scenes['plot/frPlot 全文'] = () => {
  const ax = frAxis(false, 8000),
    ws = frWs(ax, 17),
    r = frPlot({ ax, ws, c: curves(SETS.低域通過, ws, 1), bot: -40, ch2: 'gd' });
  return r;
};

/* math */
scenes['math/mnum・mdeg'] = () => ({
  mnum: [0, 1, 0.5, -0.5, 12345.678, 1e-5, -2.5e-7, 1e6, 3.2e9, Number.NaN, Infinity, -Infinity].map((v) => mnum(v)),
  桁数: [mnum(Math.PI, 2), mnum(Math.PI, 6)],
  mdeg: [0, 12.345, -0.001, -45, 180, 359.999].map(mdeg),
});
scenes['math/geoMath'] = () => ({
  通常: geoMath({ k: 0.5, pz: 1.2, pp: 0.4, sz: 40, sp: 25 }),
  括弧が要る: str(geoMath({ k: 1, pz: 1, pp: 1, sz: 10, sp: -30 })),
  折り返す: str(geoMath({ k: 1, pz: 2, pp: 0.5, sz: 400, sp: 10 })),
  零: str(geoMath({ k: 1, pz: 0, pp: 1, sz: 0, sp: 0 })),
  無限大: str(geoMath({ k: 1, pz: 1, pp: 0, sz: 0, sp: 0 })),
});
scenes['math/tfMath・sosMath'] = () => ({
  tf: [
    [0, 0],
    [1, 2],
    [2, 2],
    [3, 3],
    [4, 6],
    [8, 8],
  ].map(([m, n]) => str(tfMath(m, n))),
  sos: [1, 2, 4].map((s) => str(sosMath(s))),
});

export default scenes;
