/**
 * pid の計算の固定。model（PID 制御器・川の中のボートの 100 秒の計算・1 ステップずつ進める版・応答の指標・
 * 出来事ごとの測定・ゲインの自動調整・縦軸の目盛り）と river（図の範囲と目盛りの間隔）を通す。
 * 対象外: RiverFig（Canvas の描画）・live・client・params・Theory・描画
 */
import {
  BAND_MIN,
  Boat,
  DT,
  GAIN_LIST,
  HOLD,
  type In,
  Meter,
  metrics,
  N,
  PIDController,
  ROWS,
  record,
  simulate,
  TUNE_OS,
  TUNE_VMAX,
  tune,
  tuneCost,
  vscale,
} from '../../../src/tools/pid/model';
import { FOAM_LIFE, tickStep, viewOf } from '../../../src/tools/pid/river';
import type { Scenes } from '../support';

const scenes: Scenes = {};

/** 既定に近い入力（場面ごとに新しく作る） */
const inp = (o: Partial<In> = {}): In => ({ kp: 0.5, ki: 0.02, kd: 2, x0: 0, r: 20, v0: 0, w: 0, al: 0.3, c: 0, ...o });

const CASES: [string, Partial<In>][] = [
  ['既定', {}],
  ['流れあり', { w: -1 }],
  ['抵抗あり', { c: 0.5 }],
  ['初速あり', { v0: 3, x0: 5, r: -10 }],
  ['比例と微分', { ki: 0, kd: 3 }],
  ['行き過ぎが大きい', { kp: 0.5, ki: 0, kd: 0.5 }],
  ['発散', { kp: 20, ki: 5, kd: 0, al: 1 }],
  ['目標が同じ', { x0: 4, r: 4 }],
  ['ゲイン 0', { kp: 0, ki: 0, kd: 0 }],
];

scenes['model/定数'] = () => ({ DT, N, TUNE_OS, TUNE_VMAX, HOLD, BAND_MIN, ROWS, GAIN_LIST });
scenes['model/PIDController'] = () => {
  const c = new PIDController(2, 0.5, 1);
  return {
    gains: [c.kp, c.ki, c.kd],
    出力: [
      c.calculate(10, 0, 0.1),
      c.calculate(10, 2, 0.1),
      c.calculate(10, 5, 0.1),
      c.calculate(10, 10, 0.1),
      c.calculate(0, 10, 0.1),
    ],
    微分のみ: ((d) => [d.calculate(1, 0, 0.5), d.calculate(1, 0.5, 0.5)])(new PIDController(0, 0, 1)),
  };
};
for (const [k, o] of CASES)
  scenes[`model/simulate ${k}`] = () => {
    const p = inp(o),
      s = simulate(p);
    return { n: s.n, X: s.X, V: s.V, 指標: metrics(s, p.x0, p.r) };
  };
scenes['model/Boat は simulate と同じ列'] = () => {
  const p = inp({ w: -0.5, c: 0.2 }),
    s = simulate(p),
    b = new Boat(p),
    X = new Float64Array(N);
  X[0] = b.x;
  for (let i = 1; i < N; i++) {
    b.step();
    X[i] = b.x;
  }
  let d = 0;
  for (let i = 0; i < N; i++) d = Math.max(d, Math.abs(X[i] - s.X[i]));
  return { 最大の差: d, 時刻: b.t, 位置: b.x, 速度: b.v, 項: [b.up, b.ui, b.ud, b.u], 発散: b.diverged };
};
scenes['model/Boat 操作'] = () => {
  const b = new Boat(inp({ w: 0.3 }));
  const log: unknown[] = [];
  for (let i = 0; i < 100; i++) b.step();
  log.push(['100 歩', b.x, b.v, b.a, b.u]);
  b.push(-2);
  for (let i = 0; i < 50; i++) b.step();
  log.push(['押した', b.x, b.v]);
  b.setOn(false);
  for (let i = 0; i < 50; i++) b.step();
  log.push(['切る', b.x, b.v, b.u, b.on]);
  b.setOn(true);
  for (let i = 0; i < 5; i++) b.step();
  log.push(['入れる', b.x, b.up, b.ui, b.ud]);
  b.reset(inp({ x0: -3, r: 8 }));
  log.push(['reset', b.x, b.v, b.a, b.t, b.p.r]);
  b.setOn(true);
  b.p = inp({ kp: 100, ki: 100, kd: 0, al: 1 });
  for (let i = 0; i < 400; i++) b.step();
  log.push(['発散', b.diverged, Number.isFinite(b.x)]);
  return log;
};
for (const [k, o] of CASES.slice(0, 4).concat(CASES.slice(6, 7)))
  scenes[`model/record ${k}`] = () => {
    const p = inp(o),
      r = record(p);
    return { n: r.n, X: r.X, V: r.V, A: r.A, UP: r.UP, UI: r.UI, UD: r.UD, 指標: metrics(r, p.x0, p.r) };
  };
scenes['model/metrics 境目'] = () => {
  const mk = (xs: number[]) => ({ X: Float64Array.from(xs), V: new Float64Array(xs.length), n: xs.length });
  return {
    一点: metrics(mk([0]), 0, 0),
    一点の目標違い: metrics(mk([2]), 0, 10),
    途中で打ち切り: metrics({ ...mk([0, 1, 2]), n: 3 }, 0, 10),
    行き過ぎ: metrics(simulate(inp({ kp: 1.2, ki: 0, kd: 0.3 })), 0, 20),
    ゆっくり: metrics(simulate(inp({ kp: 0.02, ki: 0, kd: 0, al: 0.05 })), 0, 20),
    負の向き: metrics(simulate(inp({ x0: 20, r: 0 })), 20, 0),
  };
};
scenes['model/tuneCost'] = () => {
  const out: Record<string, number> = {};
  for (const [k, o] of CASES) out[k] = tuneCost(inp(o));
  out.行き過ぎ = tuneCost(inp({ kp: 2, ki: 0.1, kd: 0.2 }));
  out.速すぎる = tuneCost(inp({ kp: 8, ki: 0, kd: 4, al: 1, r: 200 }));
  return out;
};
scenes['model/tune'] = () => ({
  既定: tune(inp({ kp: 0, ki: 0, kd: 0 })),
});
scenes['model/tune 整定できない'] = () => tune(inp({ al: 0, x0: 0, r: 20 }));

scenes['model/Meter 目標の変更'] = () => {
  const m = new Meter(),
    b = new Boat(inp({ kp: 1.2, ki: 0.02, kd: 0.5 }));
  m.begin('start', b.t, b.x, b.p.r);
  const snap: unknown[] = [m.get()];
  for (let i = 0; i < 700; i++) {
    b.step();
    m.sample(b.t, b.x, b.v);
    if (i === 99 || i === 299 || i === 699) snap.push(m.get());
  }
  b.p.r = -10;
  m.begin('target', b.t, b.x, b.p.r);
  for (let i = 0; i < 400; i++) {
    b.step();
    m.sample(b.t, b.x, b.v);
  }
  snap.push(m.get());
  return snap;
};
scenes['model/Meter 押す'] = () => {
  const m = new Meter(),
    b = new Boat(inp({ x0: 20, r: 20, v0: 0, kp: 1, kd: 1.5 }));
  b.push(2);
  m.begin('push', b.t, b.x, b.p.r);
  for (let i = 0; i < 300; i++) {
    b.step();
    m.sample(b.t, b.x, b.v);
  }
  const a = m.get();
  m.begin('pid', b.t, b.x, 20);
  m.sample(b.t, b.x, b.v);
  return { 押す: a, 入に戻す: m.get() };
};

scenes['model/vscale'] = () => ({
  基本: [
    [0, 10],
    [-5, 5],
    [-1, 20],
    [3, 7],
    [-8, -2],
    [0, 0],
    [-0.3, 0.4],
    [1e-6, 2e-6],
    [-1000, 5],
  ].map(([lo, hi]) => vscale(lo, hi, 1)),
  行数: [vscale(0, 10, 1, 4), vscale(-3, 3, 1, 2), vscale(0, 7, 1, 8)],
  既定の幅: vscale(0, 0, 2.5),
});

/* river */
scenes['river/viewOf'] = () => ({
  ふつう: viewOf(0, 20),
  広い: viewOf(-100, 300),
  近い: viewOf(5, 5),
  逆向き: viewOf(30, -10),
  小さい: viewOf(0, 1),
});
scenes['river/tickStep'] = () => ({
  FOAM_LIFE,
  step: [
    [10, 3],
    [50, 5],
    [100, 9],
    [0.7, 4],
    [1234, 6],
    [8, 5],
    [3, 3],
    [1e-3, 3],
  ].map(([span, t]) => tickStep(span, t)),
});

export default scenes;
