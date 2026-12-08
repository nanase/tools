/**
 * engine の計算の固定。gas（流れの式と管の端の境界）・duct（導波管）・spec（弁のリフトと諸元の組み立て）・
 * engine の模型 EngineSim（短い運転: 負荷なし・台上・走行と変速）・worker の torqueAt。
 * audio（Web Audio）・worklet・figure・params・wave の定数は対象外。EngineSim は音圧の列を返す音の模型でもあるが、
 * 計算そのもの（DOM に依存しない）なので、短い運転の状態を固定する。worker の onmessage は import しても呼ばれない
 */
import { Duct, type SegSpec } from '../../../src/lib/acoustics/engine/duct';
import { EngineSim } from '../../../src/lib/acoustics/engine/engine';
import {
  type EndState,
  gammaOf,
  Orifice,
  P_ATM,
  R_GAS,
  RHO_ATM,
  solveEnd,
  T_ATM,
} from '../../../src/lib/acoustics/engine/gas';
import {
  type EngineId,
  JA55,
  JA65,
  liftAt,
  MUFFLERS,
  type MufflerId,
  specOf,
} from '../../../src/lib/acoustics/engine/spec';
import { torqueAt } from '../../../src/tools/engine/worker';
import { coarsened } from '../calc-util';
import type { Scenes } from '../support';

const scenes: Scenes = {};

/* ---------- gas ---------- */
scenes['gas/定数と比熱比'] = () => ({
  R_GAS,
  P_ATM,
  T_ATM,
  RHO_ATM,
  gamma: [250, 298, 600, 1000, 1500, 2200].map(gammaOf),
});
scenes['gas/Orifice 圧力比の全域'] = () => {
  const out: Record<string, unknown> = {};
  for (const g of [1.33, 1.4]) {
    const o = new Orifice(g),
      r: Record<string, unknown> = {};
    /* 容器 → 管（pp が小さい）から、ほぼ釣り合い、逆流まで */
    for (const pp of [0.05, 0.3, 0.52, 0.528, 0.6, 0.8, 0.95, 0.9995, 1, 1.0005, 1.05, 1.5, 3])
      r[`pp=${pp}`] = { m: o.flow(1e-4, P_ATM, 400, P_ATM * pp, 350), dm: o.dm };
    out[`γ=${g}`] = r;
  }
  return out;
};
scenes['gas/Orifice 面積と温度'] = () => {
  const o = new Orifice(1.4);
  return {
    面積2倍: [1e-4, 2e-4].map((A) => o.flow(A, 2e5, 800, 1.2e5, 400)),
    温度: [300, 600, 1200].map((T) => o.flow(1e-4, 2e5, T, 1.2e5, 400)),
    面積0: o.flow(0, 2e5, 800, 1.2e5, 400),
  };
};
scenes['gas/solveEnd'] = () => {
  const o = new Orifice(1.38),
    out: Record<string, unknown> = {};
  const cases: [string, number, number, number, number, number, number, number][] = [
    ['容器が高圧', 1e-4, 3e5, 900, 0, P_ATM, 5e4, 400],
    ['管が高圧', 1e-4, 1e5, 900, 3e4, P_ATM, 5e4, 400],
    ['ほぼ釣り合い', 1e-4, P_ATM, 400, 0, P_ATM, 5e4, 300],
    ['波が負', 5e-5, 1.5e5, 700, -2e4, P_ATM, 2e5, 500],
    ['面積 0', 0, 2e5, 700, 1e4, P_ATM, 5e4, 400],
    ['大きな面積', 5e-4, 2e5, 700, 0, P_ATM, 1e4, 400],
  ];
  for (const [n, A, p1, T1, w, pm, zc, Tp] of cases) {
    const st: EndState = { pe: P_ATM, m: 0 };
    solveEnd(o, A, p1, T1, w, pm, zc, Tp, st);
    const again: EndState = { pe: st.pe, m: 0 };
    solveEnd(o, A, p1, T1, w, pm, zc, Tp, again);
    out[n] = { pe: st.pe, m: st.m, 再び: again.pe };
  }
  return out;
};

/* ---------- duct ---------- */
const MUF = (id: MufflerId): readonly SegSpec[] => MUFFLERS[id].segs;
/** 管を n 標本動かして、出口の流量と途中の圧力を返す（左端へ先頭の 1 標本だけのパルスを入れる） */
function ring(d: Duct, n: number, left: (i: number) => number, right: (i: number) => number) {
  const mOut: number[] = [],
    pMid: number[] = [],
    aR: number[] = [];
  for (let i = 0; i < n; i++) {
    d.prepare();
    d.commit(left(i), right(i));
    mOut.push(d.mOut);
    pMid.push(d.pressureAt(Math.floor(d.n / 2), 0.5));
    aR.push(d.aR[d.n - 1]);
  }
  return { mOut, pMid, aR };
}
scenes['duct/管の形 マフラーごと'] = () => {
  const out: Record<string, unknown> = {};
  for (const id of ['stock', 'delta'] as const) {
    const d = new Duct(MUF(id), 24000, true);
    const at = (Tx: number) => {
      d.setTemp(Tx);
      return { delay: d.delay.slice(), zc: d.zc.slice(), c: d.c.slice(), T: d.T.slice(), rhoEnd: d.rhoEnd() };
    };
    out[id] = {
      n: d.n,
      open: d.open,
      外気: at(298),
      排気800: at(800),
      排気1200: at(1200),
      seg: [d.seg(0), d.seg(d.n - 1)],
    };
  }
  return out;
};
scenes['duct/開いた端 パルスの伝わり'] = () => {
  const out: Record<string, unknown> = {};
  for (const id of ['stock', 'delta'] as const) {
    const d = new Duct(MUF(id), 24000, true);
    d.setTemp(700);
    const r = ring(
      d,
      900,
      (i) => (i < 6 ? 800 * Math.sin((Math.PI * i) / 6) : 0),
      () => 0,
    );
    out[id] = { mOut: r.mOut, 中間の圧力: r.pMid, 端の波: r.aR };
  }
  return out;
};
scenes['duct/閉じた端と温度の変化'] = () => {
  const segs: SegSpec[] = [
    { len: 0.2, d: 0.024, heat: 0 },
    { len: 0.3, d: 0.05, heat: 0.5, absorb: 5, resist: 1e5 },
    { len: 0.15, d: 0.02, heat: 0.7 },
  ];
  const d = new Duct(segs, 24000, false);
  const r = ring(
    d,
    600,
    (i) => (i === 0 ? 500 : 0),
    (i) => (i === 100 ? -300 : 0),
  );
  d.setTemp(900);
  const r2 = ring(
    d,
    300,
    (i) => (i === 0 ? 500 : 0),
    () => 0,
  );
  return {
    閉じた端: { 圧力: r.pMid, 端の波: r.aR, mOut: r.mOut.every((v) => v === 0) },
    昇温後: {
      圧力: r2.pMid,
      端の波: r2.aR,
      区間の位置: [0, 0.25, 0.5, 1].map((s) => d.pressureAt(1, s)),
      delay: d.delay.slice(),
    },
  };
};

/* ---------- spec ---------- */
scenes['spec/弁のリフト'] = () => {
  const degs = Array.from({ length: 24 }, (_, i) => i * 30);
  return {
    JA65吸気: degs.map((g) => liftAt(JA65.inValve, g)),
    JA65排気: degs.map((g) => liftAt(JA65.exValve, g)),
    JA55吸気: degs.map((g) => liftAt(JA55.inValve, g)),
    形の指数なし: degs.slice(0, 12).map((g) => liftAt({ d: 0.02, lift: 0.006, open: 0, dur: 240 }, g)),
    負の角度: [-720, -360, -25, 720 + 60].map((g) => liftAt(JA65.inValve, g)),
  };
};
scenes['spec/諸元とマフラー'] = () => ({
  JA65,
  JA55: {
    ...JA55,
    exhaust: JA55.exhaust === JA65.exhaust,
    intake: JA55.intake === JA65.intake,
    tone: JA55.tone === JA65.tone,
  },
  MUFFLERS,
});
scenes['spec/specOf'] = () => {
  const out: Record<string, unknown> = {};
  for (const e of ['ja65', 'ja55'] as EngineId[])
    for (const m of ['stock', 'delta'] as MufflerId[]) {
      const s = specOf(e, m);
      out[`${e} ${m}`] = {
        id: s.id,
        bore: s.bore,
        排気区間: s.exhaust.length,
        全長: s.exhaust.reduce((a, g) => a + g.len, 0),
        tone: s.tone ?? null,
        元と同じ配列: s.exhaust === MUFFLERS[m].segs,
      };
    }
  return out;
};

/* ---------- engine / worker ---------- */
const FS = 24000;
/** 0 の近くの値は丸めの雑音なので、意味のある桁で丸めて読む */
const rd = (x: number, d: number): number => Number(x.toFixed(d)) + 0;
/** 状態の読み出し（サイクルの角度は 0 と 4π の境で値が飛ぶので、cos と sin で読む） */
const state = (e: EngineSim) => ({
  cosPhi: rd(Math.cos(e.phi), 6),
  sinPhi: rd(Math.sin(e.phi), 6),
  rpm: e.rpm,
  m: e.m,
  T: e.T,
  mfMg: rd(e.mf * 1e6, 4),
  pCyl: e.pCyl,
  pEx: rd(e.pEx, 4),
  pIn: rd(e.pIn, 4),
  pMech: rd(e.pMech, 4),
  tExh: e.tExh,
  tGas: e.tGas,
  fuelUsed: e.fuelUsed,
  limit: e.limit,
  firing: e.firing,
  shifting: e.shifting,
  v: e.v,
  dist: e.dist,
  gear: e.gear,
  clutchT: e.clutchT,
});
/** n 標本進めて、音圧を返す */
const run = (e: EngineSim, n: number): number[] => Array.from({ length: n }, () => e.step());
/** 終わったサイクルの集計 */
const stat = (e: EngineSim) => (e.last ? { ...e.last, aPmax: rd(e.last.aPmax, 3) } : null);

scenes['engine/形と容積'] = () => {
  const e = new EngineSim(specOf('ja65', 'stock'), FS);
  return {
    Vd: e.Vd,
    vol: [0, 1, 2, 3, 4, 5, 6].map((p) => e.vol((p * Math.PI) / 3)),
    rpm: e.rpm,
    ja55Vd: new EngineSim(specOf('ja55', 'delta'), FS).Vd,
  };
};
scenes['engine/アイドリング 数サイクル'] = () => {
  const e = new EngineSim(specOf('ja65', 'stock'), FS);
  const p = run(e, 4500);
  return { 音圧: p, 状態: state(e), 集計: stat(e), 排気の温度: [e.ex.T, e.inn.T] };
};
scenes['engine/全開 台上で保つ'] = () => {
  const e = new EngineSim(specOf('ja65', 'delta'), FS, 4000);
  e.mode = 'hold';
  e.throttle = 1;
  e.cutRpm = 1e9;
  const p = run(e, 3600);
  return { 音圧: p, 状態: state(e), 集計: stat(e) };
};
scenes['engine/回転の上限と燃料カット'] = () => {
  const e = new EngineSim(specOf('ja55', 'stock'), FS, 8300);
  e.mode = 'hold';
  e.throttle = 1;
  const p = run(e, 3000),
    full = stat(e);
  e.throttle = 0;
  e.rpm = 4000;
  const q = run(e, 3000);
  return { 全開: { 音圧: p, 集計: full }, 閉じて減速: { 音圧: q, 状態: state(e), 集計: stat(e) }, 重み: e.mix };
};
scenes['engine/走行と変速'] = () => {
  const e = new EngineSim(specOf('ja65', 'stock'), FS, 3000);
  e.mode = 'drive';
  e.throttle = 1;
  e.shift(1);
  const log: unknown[] = [];
  for (let k = 0; k < 8; k++) {
    run(e, 2500);
    log.push({ gear: e.gear, shifting: e.shifting, rpm: e.rpm, v: e.v, clutchT: e.clutchT });
    if (k === 2) e.shift(1);
    if (k === 5) e.shift(-1);
  }
  e.brake = 1;
  e.throttle = 0;
  run(e, 3000);
  return { 経過: log, 最後: state(e), 質量: e.mass };
};
scenes['worker/torqueAt'] = () => ({
  ja65純正: [3000, 6000].map((r) => torqueAt('ja65', 'stock', r)),
  ja55社外: torqueAt('ja55', 'delta', 4500),
});

coarsened(scenes, ['engine/アイドリング 数サイクル', 'engine/全開 台上で保つ', 'engine/回転の上限と燃料カット']);
export default scenes;
