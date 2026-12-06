/**
 * kalman の計算の固定。kf（台車と距離計・カルマンフィルタ・正規分布の積・定常の共分散・NIS の範囲・楕円）と
 * sim（予測・観測・更新の 3 段で進める追跡と統計）。client・fig・params（描画と状態）は対象外
 */
import {
  ellipse,
  K95,
  KF,
  mulberry,
  nisBand,
  normal,
  product,
  qDwna,
  steady,
  World,
} from '../../../src/tools/kalman/kf';
import { type Setup, SPAN, Tracker } from '../../../src/tools/kalman/sim';
import { cleaned } from '../calc-util';
import type { Scenes } from '../support';

const SETUP: Setup = { T: 0.5, sa: 0.8, sz: 2, v0: 3, fq: 1, fr: 1, sp0: 5, sv0: 2 };

const scenes: Scenes = {};

/* kf */
scenes['kf/K95'] = () => K95;
scenes['kf/乱数'] = () => {
  const r = mulberry(7),
    r2 = mulberry(7);
  return { 一様: Array.from({ length: 6 }, () => r()), 正規: Array.from({ length: 12 }, () => normal(r2)) };
};
scenes['kf/product'] = () => ({
  同じ幅: product(0, 1, 2, 1),
  観測が精密: product(0, 5, 3, 0.1),
  観測が雑: product(0, 0.1, 3, 5),
  負: product(-4, 2, 1, 3),
});
scenes['kf/qDwna'] = () => [0.1, 0.5, 1, 2].map((T) => qDwna(T, 0.64));
scenes['kf/World'] = () => {
  const run = (seed: number, p0: number, v0: number, sa: number, sz: number, n: number) => {
    const w = new World(seed);
    w.reset(p0, v0);
    const zs = Array.from({ length: n }, () => w.step(0.5, sa, sz));
    return { zs, p: w.p, v: w.v, t: w.t, k: w.k };
  };
  const a = run(3, 1, 2, 0.8, 2, 20);
  return {
    種3: a,
    同じ種で同じ: a.zs.every((z, i) => z === run(3, 1, 2, 0.8, 2, 20).zs[i]),
    種4: run(4, 1, 2, 0.8, 2, 5),
    雑音なし: run(3, 0, 1, 0, 0, 5),
  };
};
scenes['kf/KF 初期'] = () => {
  const f = new KF();
  return { x: f.x, P: f.P, pri: f.pri, K: f.K, nis: f.nis };
};
scenes['kf/KF predict・update'] = () => {
  const f = new KF();
  f.reset(0, 1, 5, 2);
  const log: unknown[] = [];
  for (const z of [0.6, 1.4, 1.9, 3.2, 3.9, 5.2]) {
    f.predict(0.5, 0.64);
    const 予測 = { x: [...f.x], P: [...f.P], pri: f.pri };
    f.update(z, 4);
    log.push({ z, 予測, x: f.x, P: f.P, K: f.K, y: f.y, S: f.S, nis: f.nis });
  }
  return log;
};
scenes['kf/KF reset'] = () => {
  const f = new KF();
  f.predict(1, 1);
  f.update(2, 1);
  f.reset(3, 4, 1, 2);
  return { x: f.x, P: f.P, pri: f.pri, K: f.K, y: f.y, S: f.S, nis: f.nis };
};
scenes['kf/steady'] = () => ({
  標準: steady(0.5, 0.64, 4, 5, 2),
  観測が精密: steady(0.5, 0.64, 0.01, 5, 2),
  過程雑音が大きい: steady(0.5, 10, 4, 5, 2),
  過程雑音なし: steady(0.5, 0, 4, 5, 2, 50),
  回数少: steady(0.5, 0.64, 4, 5, 2, 3),
  刻みが違う: steady(2, 0.64, 4, 5, 2),
});
scenes['kf/nisBand'] = () => [1, 2, 5, 12, 50, 240, 1000].map((n) => nisBand(n));
scenes['kf/ellipse'] = () => ({
  標準: ellipse([1, 2], [4, 1, 2], K95, 8),
  相関なし: ellipse([0, 0], [1, 0, 4], 1, 4),
  既定の点数: ellipse([0, 0], [1, 0.5, 1], 1),
  縮退: ellipse([0, 0], [0, 0, 1], 1, 4),
  負の分散: ellipse([0, 0], [-1, 0, 1], 1, 4),
});

/* sim */
scenes['sim/Tracker 初期'] = () => {
  const t = new Tracker(SETUP);
  return {
    phase: t.phase,
    z: t.z,
    zs: t.zs,
    trail: t.trail,
    hist: t.hist,
    w: { p: t.w.p, v: t.w.v },
    f: { x: t.f.x, P: t.f.P },
    q: t.q(),
    R: t.R(),
    SPAN,
  };
};
scenes['sim/Tracker 1 段ずつ'] = () => {
  const t = new Tracker(SETUP),
    log: unknown[] = [];
  for (let i = 0; i < 9; i++) {
    t.step();
    log.push({ phase: t.phase, z: t.z, zs: t.zs.length, hist: t.hist.length, p: t.w.p, x: [...t.f.x], P: [...t.f.P] });
  }
  return log;
};
scenes['sim/Tracker full・warm'] = () => {
  const t = new Tracker(SETUP);
  t.step();
  t.full();
  const 途中から = { phase: t.phase, hist: t.hist.length, k: t.w.k };
  t.warm(60);
  return {
    途中から,
    phase: t.phase,
    k: t.w.k,
    hist: t.hist.length,
    最初の記録: t.hist[0],
    最後の記録: t.hist[t.hist.length - 1],
    zs: t.zs,
    trail: t.trail,
    stats: t.stats(),
  };
};
scenes['sim/Tracker stats'] = () => {
  const t = new Tracker(SETUP);
  const 空 = t.stats();
  t.warm(3);
  const 少 = t.stats();
  t.warm(200);
  return { 空, 少, 多: t.stats(), 記録の幅: t.hist[t.hist.length - 1].t - t.hist[0].t };
};
scenes['sim/Tracker reset と種'] = () => {
  const a = new Tracker(SETUP, 5),
    b = new Tracker(SETUP, 6);
  a.warm(10);
  b.warm(10);
  const x1 = a.f.x[0];
  a.reset();
  a.warm(10);
  return { 種5: x1, 始め直したあと: a.f.x[0], 種6: b.f.x[0], 始め直したあとの記録: a.hist.length, w: a.w.k };
};
scenes['sim/Tracker 倍率とずれ'] = () => {
  const r = (u: Partial<Setup>) => {
    const t = new Tracker({ ...SETUP, ...u });
    t.warm(120);
    return { stats: t.stats(), P: t.f.P, K: t.f.K };
  };
  return {
    過程雑音を小さく見積る: r({ fq: 0.01 }),
    過程雑音を大きく見積る: r({ fq: 100 }),
    観測の雑音を小さく見積る: r({ fr: 0.05 }),
    観測の雑音を大きく見積る: r({ fr: 20 }),
    雑音なし: r({ sa: 0, sz: 0.001 }),
    刻み小: r({ T: 0.05 }),
  };
};

/* 理論上 0 の誤差（sin π の 1e-16 など）は、固定する前に 0 へ寄せる */
cleaned(scenes, ['kf/ellipse']);

export default scenes;
