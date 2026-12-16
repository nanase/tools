/**
 * bifurcation の計算の固定。map（9 種の写像・軌道・リアプノフ指数・周期・超安定な値・分岐の位置）・
 * density（分岐図の濃さ）・sound（旋律の高さと音の標本）。
 * 対象外は audio.ts と worklet.ts（Web Audio の入口）、client・fig・params（描画と状態）
 */
import { Density, offset, PASSES } from '../../../src/tools/bifurcation/density';
import {
  ALPHA,
  ALPHA4,
  bifPoint,
  cascade,
  clampX,
  DELTA,
  DELTA4,
  doublings,
  GAUSS_A,
  HENON_B,
  iterate,
  lyapunov,
  MAPS,
  type MapId,
  NEURON,
  period,
  R_INF_LOGISTIC,
  superstable,
  Walker,
  windowStart,
  winX,
} from '../../../src/tools/bifurcation/map';
import type { View } from '../../../src/tools/bifurcation/params';
import { MapVoice, pitchOf, SOUND0, type SoundParams } from '../../../src/tools/bifurcation/sound';
import { cleaned } from '../calc-util';
import type { Scenes } from '../support';
import type { Tolerances } from '../tolerant';

const IDS = Object.keys(MAPS) as MapId[];
/** 写像ごとの代表のパラメータ（周期 → カオスの順） */
const RS: Record<MapId, number[]> = {
  logistic: [2.5, 3.2, 3.83, 3.9, 4],
  sine: [0.6, 0.8, 0.95],
  tent: [0.8, 1.5, 1.99],
  quartic: [0.6, 0.85, 0.98],
  cubic: [1.2, 2.3, 2.9],
  gauss: [-0.8, -0.2, 0.5],
  ricker: [1.5, 2.4, 3.5],
  neuron: [0.2, 0.6, 0.9],
  henon: [0.5, 1.0, 1.4],
};

const scenes: Scenes = {};

/* map: 定義と定数 */
scenes['map/定数'] = () => ({ GAUSS_A, HENON_B, NEURON, DELTA, ALPHA, R_INF_LOGISTIC, DELTA4, ALPHA4 });
scenes['map/定義'] = () =>
  Object.fromEntries(
    IDS.map((id) => {
      const m = MAPS[id],
        r = RS[id][1];
      return [
        id,
        {
          lo: m.lo,
          hi: m.hi,
          x: m.x,
          x0: m.x0,
          xs: m.xs,
          b: m.b,
          view: m.view,
          ly: m.ly,
          smooth: m.smooth,
          odd: m.odd,
          feig: m.feig,
          seed: m.seed,
          c: m.c(r),
          dc: m.dc?.(r),
          win: winX(m, r),
        },
      ];
    }),
  );
scenes['map/f・dx・dr'] = () =>
  Object.fromEntries(
    IDS.map((id) => {
      const m = MAPS[id],
        r = RS[id][1],
        [a, b] = m.x;
      return [id, [a, (a + b) / 2, m.x0, b].map((x) => ({ x, f: m.f(x, r), dx: m.dx(x, r), dr: m.dr(x, r) }))];
    }),
  );
scenes['map/winX ロジスティックの r'] = () => [-1, 0, 2.5, 3.9, 4].map((r) => winX(MAPS.logistic, r));
scenes['map/clampX'] = () => {
  const m = MAPS.logistic;
  return [-1, 0, 0.5, 1, 2, Number.NaN].map((x) => clampX(m, x));
};

/* map: 軌道 */
scenes['map/Walker 軌道'] = () =>
  Object.fromEntries(
    IDS.map((id) => {
      const m = MAPS[id],
        w = new Walker(m, RS[id][2], m.x0),
        xs = Array.from({ length: 12 }, () => w.step());
      return [id, { xs, y: w.y }];
    }),
  );
scenes['map/Walker エノンが逃げる'] = () => {
  const w = new Walker(MAPS.henon, 1.5, 0.5),
    xs = Array.from({ length: 30 }, () => w.step());
  return { xs: xs.slice(0, 12), nan: xs.findIndex((x) => Number.isNaN(x)) };
};
scenes['map/iterate'] = () =>
  Object.fromEntries(IDS.map((id) => [id, [0, 1, 10, 100].map((n) => iterate(MAPS[id], RS[id][1], MAPS[id].x0, n))]));

/*
 * map: リアプノフ指数と周期。指数が正（カオス）とそれ以外（周期。0 と、逃げた軌道の NaN も）で場面を分ける。符号が変わると、値が場面の間を移って骨格が変わる。
 * カオスの指数は軌道の取り方で揺れるので、20000 回の平均にして揺れを小さくする（下の tolerance）
 */
const lyap = (chaos: boolean) =>
  Object.fromEntries(
    IDS.map((id) => [
      id,
      RS[id].map((r) => lyapunov(MAPS[id], r, MAPS[id].x0, 1000, 20000)).filter((v) => v > 0 === chaos),
    ]),
  );
scenes['map/lyapunov 周期'] = () => lyap(false);
scenes['map/lyapunov カオス'] = () => lyap(true);
scenes['map/period'] = () =>
  Object.fromEntries(IDS.map((id) => [id, RS[id].map((r) => period(MAPS[id], r, MAPS[id].x0, 1000, 64))]));
scenes['map/period 許容と上限'] = () => [
  period(MAPS.logistic, 3.5, 0.3),
  period(MAPS.logistic, 3.5, 0.3, 4000, 2),
  period(MAPS.logistic, 3.2, 0.3, 4000, 128, 1e-12),
  period(MAPS.henon, 1.5, 0.5),
];

/* map: 超安定な周期・Feigenbaum・分岐の位置 */
scenes['map/superstable ロジスティック'] = () =>
  [
    [1, 2],
    [2, 3.2],
    [4, 3.5],
    [8, 3.554],
    [16, 3.5666],
  ].map(([N, g]) => superstable(MAPS.logistic, N, g));
scenes['map/superstable 遠い出発点'] = () => superstable(MAPS.logistic, 1, 10);
scenes['map/cascade 滑らかな写像'] = () =>
  Object.fromEntries(
    IDS.filter((id) => MAPS[id].seed).map((id) => {
      const c = cascade(MAPS[id], 5);
      return [id, { R: c.R, delta: c.delta, alpha: c.alpha, d: c.d, rInf: c.rInf }];
    }),
  );
scenes['map/cascade テント写像は投げる'] = () => {
  try {
    cascade(MAPS.tent, 4);
    return 'ok';
  } catch (e) {
    return String(e);
  }
};
scenes['map/doublings'] = () => {
  const m = MAPS.logistic;
  return doublings(m, cascade(m, 5));
};
scenes['map/bifPoint 周期倍と接線'] = () => ({
  period2: bifPoint(MAPS.logistic, 1, -1, 0.67, 2.99),
  period4: bifPoint(MAPS.logistic, 2, -1, 0.85, 3.44),
  tangent3: bifPoint(MAPS.logistic, 3, 1, 0.5, 3.83),
  遠い出発点: bifPoint(MAPS.logistic, 1, -1, 0.5, -10),
});
scenes['map/windowStart'] = () => [windowStart(MAPS.logistic, 3, 3.84), windowStart(MAPS.logistic, 5, 3.74)];

/* density: 画素ごとの濃さ。画像は 16×16 */
scenes['density/offset'] = () => Array.from({ length: 20 }, (_, k) => offset(k));
scenes['density/PASSES'] = () => PASSES;

const VIEW = (id: MapId, flip = false): View => ({
  r0: MAPS[id].view[0],
  r1: MAPS[id].view[1],
  y0: MAPS[id].x[0],
  y1: MAPS[id].x[1],
  flip,
});
const density = (id: MapId, passes: number, flip = false): Density => {
  const d = new Density(MAPS[id], VIEW(id, flip), 16, 16, 100, 60);
  for (let k = 0; k < passes; k++) d.work(Number.POSITIVE_INFINITY);
  return d;
};
for (const id of IDS)
  scenes[`density/Density ${id} 2 回`] = () => {
    const d = density(id, 2);
    return { passes: d.passes, done: d.done, ink: d.ink };
  };
scenes['density/Density 全部の回'] = () => {
  const d = new Density(MAPS.logistic, VIEW('logistic'), 16, 16, 100, 60);
  while (!d.done) d.work(Number.POSITIVE_INFINITY);
  return { passes: d.passes, done: d.done, ink: d.ink, 余計な回: d.work(Number.POSITIVE_INFINITY) };
};
scenes['density/Density 上下反転'] = () => density('logistic', 1, true).ink;
scenes['density/Density 時刻で打ち切る'] = () => {
  /* 時刻は固定なので、締め切りが過去なら 8 列で止まる */
  const d = new Density(MAPS.logistic, VIEW('logistic'), 16, 16, 100, 60),
    r1 = d.work(0),
    r2 = d.work(0);
  return { r1, r2, passes: d.passes, ink: d.ink };
};

/* sound: 旋律の高さと音の標本 */
scenes['sound/SOUND0'] = () => SOUND0;
scenes['sound/pitchOf'] = () => {
  const xs = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];
  return {
    cont: xs.map((x) => pitchOf(x, { lo: 220, oct: 2, scale: 'cont' })),
    penta: xs.map((x) => pitchOf(x, { lo: 220, oct: 2, scale: 'penta' })),
    広い: xs.map((x) => pitchOf(x, { lo: 110, oct: 4, scale: 'penta' })),
  };
};
const render = (p: SoundParams, n = 800, fs = 8000, blocks = 1): Float32Array => {
  const v = new MapVoice(),
    out = new Float32Array(n * blocks);
  v.set(p);
  for (let b = 0; b < blocks; b++) v.render(out.subarray(b * n, (b + 1) * n), n, fs);
  return out;
};
scenes['sound/MapVoice 波形 ロジスティック'] = () => render(SOUND0);
scenes['sound/MapVoice 波形 カオス'] = () => render({ ...SOUND0, r: 3.9 });
scenes['sound/MapVoice 旋律 連続'] = () => render({ ...SOUND0, mode: 'melody', rate: 20 }, 1000, 8000, 2);
scenes['sound/MapVoice 旋律 五音'] = () =>
  render({ ...SOUND0, mode: 'melody', rate: 20, r: 3.9, scale: 'penta' }, 1000, 8000, 2);
for (const id of IDS)
  scenes[`sound/MapVoice ${id}`] = () => {
    const v = new MapVoice(),
      out = new Float32Array(600);
    v.set({ ...SOUND0, map: id, r: RS[id][2], rate: 400 });
    v.render(out, 600, 8000);
    return { out, value: v.value };
  };
scenes['sound/MapVoice 写像を替える'] = () => {
  const v = new MapVoice(),
    a = new Float32Array(300),
    b = new Float32Array(300);
  v.set(SOUND0);
  v.render(a, 300, 8000);
  v.set({ ...SOUND0, map: 'henon', r: 1.0 });
  v.render(b, 300, 8000);
  return { a, b, value: v.value };
};
scenes['sound/MapVoice 逃げた値の始め直し'] = () => {
  const v = new MapVoice(),
    out = new Float32Array(2000);
  v.set({ ...SOUND0, map: 'henon', r: 1.5, rate: 4000 });
  v.render(out, 2000, 8000);
  return { out, value: v.value };
};

/* 理論上 0 の誤差（sin π の 1e-16 など）は、固定する前に 0 へ寄せる */
cleaned(scenes, ['map/f・dx・dr']);

export default scenes;

/**
 * カオスの軌道は、sin・exp・tanh・pow の最後のビットの違い（CPU と OS で違う）を育てるので、環境で値が変わる。
 * 許容は、超越関数の結果を 1 ulp ずらした 40 回の計算の広がり（標準偏差 σ）の 4 倍を超える切りのよい値にした
 * - リアプノフ指数: 4σ が指数の 5.1 % まで（neuron の r = 0.9）。0.1
 * - 濃さ: 4σ が配列の最大に対して sine 15 %・quartic 12 %・ricker 9.9 %・neuron 4.9 %・gauss 0.22 %。
 *   + と * だけの写像（logistic・tent・cubic・henon）はどの環境でも同じ値になるので広げない
 */
export const tolerance: Tolerances = {
  'map/lyapunov カオス': 0.1,
  'density/Density sine 2 回': 0.2,
  'density/Density quartic 2 回': 0.2,
  'density/Density ricker 2 回': 0.2,
  'density/Density neuron 2 回': 0.1,
  'density/Density gauss 2 回': 0.01,
};
