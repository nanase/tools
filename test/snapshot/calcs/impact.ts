/**
 * impact の計算の固定。model（大気圏突入・クレーターの大きさ・噴出物の速度・条件から計画への変換）・
 * run（コマの積み上げ・地表の線からの寸法の測定・工程の時刻）・sim（MLS-MPM の小さな計算の結果）。
 * sim は直径あたり格子 5 つ・細かい噴出物 300 個の小さな計算を、計算を打ち切る時刻を決めて終わりまで動かす。
 * 対象外は worker.ts（メッセージの受け渡し）、client・fig・params（描画と状態）
 */
import {
  BODIES,
  type BodyKey,
  type Condition,
  EJECTA,
  type EntryKind,
  ejectaSpeed,
  entry,
  finalCrater,
  IMPACTORS,
  type ImpactorKey,
  plan,
  TARGETS,
  type TargetKey,
  transientD,
  transitionD,
} from '../../../src/tools/impact/model';
import { addFrame, analyze, measureCrater, type Run, smooth } from '../../../src/tools/impact/run';
import { createSim } from '../../../src/tools/impact/sim';
import { frameBuffers, type SimFrame, type SimParams } from '../../../src/tools/impact/types';
import type { Scenes } from '../support';

const BODY_KEYS = Object.keys(BODIES) as BodyKey[];
const TARGET_KEYS = Object.keys(TARGETS) as TargetKey[];
const IMP_KEYS = Object.keys(IMPACTORS) as ImpactorKey[];

const COND: Condition = { L: 50, v: 20, th: 45, body: 'earth', air: true, imp: 'stone', tgt: 'rock', q: 5 };

const scenes: Scenes = {};

/* model: 表 */
scenes['model/表'] = () => ({ BODIES, TARGETS, IMPACTORS, EJECTA });

/* model: 大気圏突入 */
scenes['model/entry 大きさと速さ'] = () =>
  Object.fromEntries(
    [1, 10, 50, 300, 2000].map((L) => [
      `L${L}`,
      Object.fromEntries(
        [(3000 / 3000) * 11e3, 20e3, 40e3].map((v) => [`v${v}`, entry(L, 3000, v, 45, BODIES.earth, true)]),
      ),
    ]),
  );
scenes['model/entry 種類が変わる'] = () => {
  const out: Record<string, unknown> = {};
  const kinds = new Map<EntryKind, string>();
  for (const L of [0.5, 2, 5, 10, 20, 50, 100, 500])
    for (const rhoi of [1000, 3000, 7800]) {
      const e = entry(L, rhoi, 17e3, 45, BODIES.earth, true);
      kinds.set(e.kind, `L${L} rho${rhoi}`);
      out[`L${L} rho${rhoi}`] = e;
    }
  return { 種類の例: [...kinds.entries()], out };
};
scenes['model/entry 天体と角度'] = () => ({
  大気なし指定: entry(50, 3000, 20e3, 45, BODIES.earth, false),
  月: entry(50, 3000, 20e3, 45, BODIES.moon, true),
  火星: entry(50, 3000, 20e3, 45, BODIES.mars, true),
  金星: entry(50, 3000, 20e3, 45, BODIES.venus, true),
  角度: [15, 30, 60, 90].map((th) => entry(50, 3000, 20e3, th, BODIES.earth, true)),
});

/* model: クレーター */
for (const t of TARGET_KEYS)
  scenes[`model/transientD ${t}`] = () =>
    Object.fromEntries(
      IMP_KEYS.map((i) => [i, [1, 100, 10000].map((L) => transientD(L, IMPACTORS[i].rho, 20e3, 45, 9.81, t))]),
    );
scenes['model/transientD 重力と角度'] = () => ({
  重力: BODY_KEYS.map((b) => transientD(100, 3000, 20e3, 45, BODIES[b].g, 'rock')),
  角度: [10, 30, 45, 60, 90].map((th) => transientD(100, 3000, 20e3, th, 9.81, 'rock')),
  速さ: [5e3, 1e4, 2e4, 7e4].map((v) => transientD(100, 3000, v, 45, 9.81, 'water')),
});
scenes['model/transitionD'] = () => BODY_KEYS.map((b) => transitionD(BODIES[b].g));
scenes['model/finalCrater'] = () =>
  Object.fromEntries(
    [100, 1e3, 5e3, 2e4, 1e5, 6e5].map((D) => [`Dtc${D}`, BODY_KEYS.map((b) => finalCrater(D, BODIES[b].g))]),
  );
scenes['model/ejectaSpeed'] = () =>
  Object.fromEntries(
    TARGET_KEYS.map((t) => [t, [0.5, 1, 1.5, 3, 10, 100].map((x) => ejectaSpeed(EJECTA[t], x * 500, 500, 9.81))]),
  );
scenes['model/ejectaSpeed 範囲外'] = () => ({
  遠い: ejectaSpeed(EJECTA.rock, 1e9, 500, 9.81),
  縁ちょうど: ejectaSpeed(EJECTA.rock, EJECTA.rock.n2 * 500, 500, 9.81),
  中心: ejectaSpeed(EJECTA.rock, 0, 500, 9.81),
  重力0: ejectaSpeed(EJECTA.rock, 500, 500, 0),
});

/* model: 計画 */
scenes['model/plan 条件ごと'] = () =>
  Object.fromEntries(
    (
      [
        ['標準', COND],
        ['月', { ...COND, body: 'moon' }],
        ['金星の砂', { ...COND, body: 'venus', tgt: 'sand' }],
        ['水と氷', { ...COND, tgt: 'water', imp: 'ice', L: 200 }],
        ['鉄の小さい隕石', { ...COND, imp: 'iron', L: 2, v: 15 }],
        ['大気なし', { ...COND, air: false }],
        ['火星の巨大', { ...COND, body: 'mars', L: 1e4, v: 30 }],
        ['垂直', { ...COND, th: 90 }],
        ['浅い角度', { ...COND, th: 10 }],
      ] as [string, Condition][]
    ).map(([k, c]) => [k, plan(c)]),
  );

/* run */
scenes['run/smooth'] = () => {
  const a = Float32Array.from({ length: 12 }, (_, i) => (i === 5 ? -1e9 : Math.sin(i)));
  return { 通常: smooth(a), 全部欠け: smooth(new Float32Array(6).fill(-1e9)), 短い: smooth(Float32Array.from([1])) };
};
/** 縁と穴のある地表の線（衝突点が x = 0、幅 400 m、1 m 間隔） */
function surface(shift = 0): Float32Array {
  const n = 401,
    s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i - 200 - shift,
      r = Math.abs(x);
    s[i] = r < 60 ? -20 + (r / 60) ** 2 * 20 : r < 90 ? 5 * Math.cos(((r - 60) / 30) * (Math.PI / 2)) : 0;
  }
  return s;
}
scenes['run/measureCrater'] = () => ({
  中心: measureCrater(surface(), 1, 400, 0, 60),
  ずれた中心: measureCrater(surface(10), 1, 400, 10, 60),
  半径の見積りが小さい: measureCrater(surface(), 1, 400, 0, 20),
  欠けた線: measureCrater(
    Float32Array.from(surface(), (v, i) => (i < 150 ? -1e9 : v)),
    1,
    400,
    0,
    60,
  ),
});

/* sim: 小さい計算 */
const SIM: SimParams = {
  D: 100,
  Lc: 12,
  v: 15000,
  thetaDeg: 45,
  g: 9.81,
  target: 'rock',
  impactor: 'stone',
  airRho: 1,
  atmH: 8000,
  R: 6371e3,
  dxN: 5,
  cVib: 0.15,
  tMaxF: 3,
  ej: { law: EJECTA.rock, a: 6, Rc: 50, n: 300 },
  tEnd: 60,
};
/** 結果は読むだけで書き換えない。同じ条件の計算は 1 度だけ行う（乱数は計算の中で種を決めていて、場面の乱数に依らない） */
const SIMS = new Map<string, ReturnType<typeof runSimNow>>();
/** 終わりまで動かし、コマを集める。時刻は固定なので 1 回の tick で終わりまで進む */
function runSimNow(p: SimParams) {
  const s = createSim(p),
    frames: SimFrame[] = [];
  let guard = 0;
  while (!s.tick(1e9, (f) => frames.push(f)) && ++guard < 50);
  return { s, frames, res: s.result() };
}
function runSim(p: SimParams) {
  const key = JSON.stringify(p);
  const hit = SIMS.get(key);
  if (hit) return hit;
  const r = runSimNow(p);
  SIMS.set(key, r);
  return r;
}
const frameOut = (f: SimFrame) => ({
  t: f.t,
  base: f.base,
  xy: f.xy,
  heat: f.heat,
  pr: f.pr,
  jv: f.jv,
  surf: f.surf,
  wave: f.wave,
  air: f.air,
  land: f.land,
});
scenes['sim/createSim 標準'] = () => {
  const { s, frames, res } = runSim(SIM);
  const base = frames.filter((f) => f.base).length;
  return {
    info: s.info,
    コマ数: frames.length,
    格子のコマ: frames.length - base,
    第3段階のコマ: base,
    最初: frameOut(frames[0]),
    中ほど: frameOut(frames[frames.length >> 1]),
    最後: frameOut(frames[frames.length - 1]),
    res,
    buffers: frameBuffers(frames[0]).length,
  };
};
scenes['sim/createSim 砂・大気なし・垂直'] = () => {
  const { s, frames, res } = runSim({
    ...SIM,
    target: 'sand',
    impactor: 'iron',
    airRho: 0,
    thetaDeg: 90,
    g: 1.62,
    R: 1737e3,
    ej: { law: EJECTA.sand, a: 6, Rc: 50, n: 200 },
  });
  return {
    n: s.info.n,
    dx: s.info.dx,
    コマ数: frames.length,
    最後の格子のコマ: frameOut(frames.filter((f) => !f.base).slice(-1)[0]),
    res,
  };
};
scenes['sim/createSim 水'] = () => {
  const { s, frames, res } = runSim({
    ...SIM,
    target: 'water',
    impactor: 'ice',
    thetaDeg: 60,
    ej: { law: EJECTA.water, a: 6, Rc: 50, n: 100 },
  });
  return { n: s.info.n, コマ数: frames.length, res };
};
scenes['sim/createSim 天体全体'] = () => {
  /* 衝突の大きさが天体の半径に近いと天体全体を計算する */
  const { s, frames, res } = runSim({
    ...SIM,
    D: 400,
    R: 300,
    Lc: 40,
    g: 2,
    v: 5000,
    dxN: 4,
    ej: { law: EJECTA.rock, a: 20, Rc: 100, n: 100 },
    tEnd: 30,
  });
  return {
    info: { n: s.info.n, nx: s.info.nx, nyB: s.info.nyB, dx: s.info.dx, Rw: s.info.Rw, whole: s.info.whole },
    コマ数: frames.length,
    res,
  };
};
scenes['sim/createSim 一定の時間で打ち切る'] = () => {
  /* 時刻が動かないので、tick は終わるまで 1 回で進む。2 回目は終わった状態を返す */
  const s = createSim({ ...SIM, tEnd: 20 }),
    f1: SimFrame[] = [],
    a = s.tick(1e9, (f) => f1.push(f)),
    f2: SimFrame[] = [],
    b = s.tick(1e9, (f) => f2.push(f));
  return { a, b, 一回目: f1.length, 二回目: f2.length };
};

/* run: sim のコマを積む */
scenes['run/addFrame・analyze'] = () => {
  const { s, frames, res } = runSim(SIM),
    c = COND,
    run: Run = {
      c,
      pl: plan(c),
      info: s.info,
      frames: [],
      land: [],
      res: null,
      secs: 0,
      lastGrid: null,
      tFall: null,
      tr: null,
      trFixed: false,
      aMax: 0,
      aSeen: 0,
      mt: null,
      st: [],
      col: null,
    };
  /* 計算の途中の解析（結果なし）と、終わったあとの解析 */
  for (const f of frames.slice(0, 40)) addFrame(run, f);
  analyze(run);
  const 途中 = { 工程: run.st, tr: run.tr?.t ?? null, 固定: run.trFixed, aMax: run.aMax, aSeen: run.aSeen };
  for (const f of frames.slice(40)) addFrame(run, f);
  run.res = res;
  analyze(run);
  return {
    途中,
    コマ数: run.frames.length,
    着地: run.land,
    各コマの着地数: run.frames.map((f) => f.landN).filter((_, i) => i % 15 === 0),
    tFall: run.tFall,
    tr: run.tr?.t ?? null,
    固定: run.trFixed,
    aMax: run.aMax,
    mt: run.mt,
    st: run.st,
    第3段階のコマが岩を借りる: run.frames.filter((f) => f.base).every((f) => f.xy === run.lastGrid?.xy),
  };
};
scenes['run/analyze コマも情報もない'] = () => {
  const run = { frames: [], info: null } as unknown as Run;
  analyze(run);
  return { st: run.st ?? null };
};

export default scenes;
