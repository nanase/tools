/**
 * piano-action の計算の固定。geom（部品と接触の表）・model（姿勢・接触の食い込み・整調から点の位置・運動方程式）・
 * sim（力の曲線・強打 1 回の動き・記録の読み出し）・stages（出来事と段階の分け）・live（押している間の計算）。
 * 強打 1 回は 3 万歩を超えるので 1 回だけ流し、段階の分けは手で作った記録でも通す。
 * 対象外は params・client・worker・style（画面）と、立体図（figs/piano-action.ts で見る）、force・outline（データの表）
 */

import {
  BODIES,
  CONTACTS,
  FEAT,
  G,
  JACK_T,
  JOINT_A,
  MASS,
  PG1,
  PG2,
  PG3,
  PK2,
  PW2,
  PW3,
  Q_FIG,
  REP_K,
  REP_TH0,
} from '../../../src/lib/cards/shared/piano-action-geom';
import { perfNow } from '../../../src/lib/num/clock';
import { LiveAction } from '../../../src/tools/piano-action/live';
import { Action, gp, headGap, pose, REG0, type Reg, rigOf, touch } from '../../../src/tools/piano-action/model';
import {
  at,
  DT,
  dipAt,
  EVERY,
  FF,
  FP,
  FRAME,
  fnAt,
  forceAt,
  gapAt,
  headSpeed,
  qAt,
  REP,
  type Run,
  simulate,
  type TouchKind,
} from '../../../src/tools/piano-action/sim';
import { D, events, NAME, type StageId, stageAt, stages } from '../../../src/tools/piano-action/stages';
import type { Scenes } from '../support';
import type { Tolerances } from '../tolerant';

const row = (...v: (number | string)[]) =>
  v.map((x) => (typeof x === 'number' ? Number(x.toPrecision(5)) : x)).join(' ');
const Q0 = [...Q_FIG];
const NC = CONTACTS.length;

/** 強打 1 回の記録（読むだけで書き換えない。計算が重いので 1 回だけ作る） */
let forte: Run | null = null;
const forteRun = (): Run => {
  forte ??= simulate('forte', REG0);
  return forte;
};

/** 手で作る記録。press は力の山（始まり・終わりのコマ）、string は弦に触れているコマ */
interface Spec {
  n: number;
  press: [number, number][];
  string: [number, number][];
  knuckle?: [number, number][];
  letoff?: [number, number][];
  check?: [number, number][];
  /** 鍵が下がっているコマの範囲 */
  down: [number, number];
}
const synth = (s: Spec): Run => {
  const rig = rigOf(REG0, Q0);
  const q = new Float32Array(s.n * 5),
    fn = new Float32Array(s.n * NC),
    force = new Float32Array(s.n);
  const inR = (i: number, rs?: [number, number][]) => !!rs?.some((r) => i >= r[0] && i < r[1]);
  for (let i = 0; i < s.n; i++) {
    q.set(Q0, i * 5);
    q[i * 5] = Q0[0] - (inR(i, [s.down]) ? 0.002 : 0);
    q[i * 5 + 4] = Q0[4] - 0.0004 * Math.min(i, 150);
    for (const [a, b] of s.press) if (i >= a && i < b) force[i] = 10 * Math.sin((Math.PI * (i - a)) / (b - a));
    if (inR(i, s.string)) fn[i * NC + 11] = 3;
    if (inR(i, s.knuckle)) fn[i * NC + 6] = 3;
    if (inR(i, s.letoff)) fn[i * NC + 7] = 2;
    if (inR(i, s.check)) fn[i * NC + 3] = 2;
  }
  return { kind: 'forte', reg: REG0, rig, n: s.n, q, fn, force, q0: Q0 };
};
const SPECS: Record<string, Spec> = {
  普通: {
    n: 450,
    press: [[20, 300]],
    string: [[120, 124]],
    letoff: [[100, 120]],
    check: [[150, 200]],
    down: [20, 340],
  },
  ブロッキング: { n: 350, press: [[20, 250]], string: [[100, 150]], knuckle: [[100, 150]], down: [20, 300] },
  空振り: { n: 300, press: [[20, 200]], string: [], letoff: [[100, 120]], down: [20, 260] },
  二度打ち: {
    n: 450,
    press: [[20, 300]],
    string: [
      [120, 124],
      [150, 154],
    ],
    letoff: [[100, 120]],
    check: [[180, 220]],
    down: [20, 340],
  },
  連打: {
    n: 700,
    press: [
      [20, 250],
      [330, 600],
    ],
    string: [
      [120, 124],
      [430, 434],
    ],
    letoff: [
      [100, 120],
      [410, 430],
    ],
    check: [[150, 230]],
    down: [20, 650],
  },
  連打できない: {
    n: 700,
    press: [
      [20, 250],
      [330, 600],
    ],
    string: [[120, 124]],
    letoff: [[100, 120]],
    check: [[150, 230]],
    down: [20, 650],
  },
  押さない: { n: 100, press: [], string: [], down: [0, 0] },
};

const scenes: Scenes = {};

/* geom */
scenes['geom/部品と定数'] = () => ({
  BODIES,
  MASS,
  PG1,
  PG2,
  PG3,
  PW2,
  PW3,
  PK2,
  JOINT_A,
  JACK_T,
  REP_K,
  REP_TH0,
  Q_FIG,
  G,
});
scenes['geom/点と形'] = () => FEAT;
scenes['geom/接触'] = () => CONTACTS.map((c) => row(c.n, c.name, c.p.join('-'), c.a, c.b, c.c, c.D, c.A, c.B1, c.B2));

/* model */
scenes['model/姿勢'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, q] of [
    ['図', Q0],
    ['零', [0, 0, 0, 0, 0]],
    ['傾き', [0.05, 0.1, 0.3, 0.35, 0.8]],
  ] as const) {
    const P = pose(q);
    out[name] = { pose: P, gp: BODIES.map((b) => gp(P, b, [0.01, 0.02])) };
  }
  return out;
};
scenes['model/接触の食い込み'] = () => {
  const rig = rigOf(REG0, Q0);
  const out: Record<string, unknown> = { rig };
  for (const [name, q] of [
    ['図', Q0],
    ['押した', [0.0, 0.06, 0.3, 0.37, 0.3]],
    ['振った', [0.01, 0.04, 0.36, 0.4, 0.15]],
  ] as const) {
    const P = pose(q);
    out[name] = CONTACTS.map((c) => {
      const T = touch(P, c, rig);
      return row(c.n, T.pen, T.n[0], T.n[1], T.x[0], T.x[1], T.sb, T.cb);
    });
  }
  return out;
};
scenes['model/頭と弦の間'] = () => {
  const rig = rigOf(REG0, Q0);
  return [0, 0.1, 0.2, 0.2922, 0.4, 0.6].map((a) => headGap(pose([Q0[0], Q0[1], Q0[2], Q0[3], a]), rig.str));
};
scenes['model/整調から点の位置'] = () => {
  const regs: Record<string, Reg> = {
    既定: REG0,
    浅い: { ...REG0, dip: 0.008, blow: 0.04, letoff: 0.0015, drop: 0.002, check: 0.012 },
    深い: { ...REG0, dip: 0.012, blow: 0.056, letoff: 0.003, drop: 0.004, check: 0.02, spring: 1.4 },
    ばね弱: { ...REG0, spring: 0.6 },
  };
  return Object.fromEntries(Object.entries(regs).map(([k, r]) => [k, rigOf(r, Q0)]));
};
const stepLog = (a: Action) => row(...a.q, ...a.qd, a.t, ...a.fn);
scenes['model/Action 力なし'] = () => {
  const a = new Action(rigOf(REG0, Q0), Q0);
  const log: string[] = [stepLog(a)];
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < 100; i++) a.step(DT);
    log.push(stepLog(a));
  }
  return log;
};
/* 一定の力で押す。打弦（1032 歩目）のあとチェック（1310 歩目）までの 3 点。チェックの後は接触が付いたり離れたりして、環境の差が育つ */
scenes['model/Action 押す'] = () => {
  const a = new Action(rigOf(REG0, Q0), Q0);
  a.force = 15;
  const log: string[] = [];
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < 400; i++) a.step(DT);
    log.push(stepLog(a));
  }
  return log;
};
scenes['model/Action 初めの姿勢の指定'] = () => {
  const rig = rigOf({ ...REG0, spring: 2 }, Q0);
  const a = new Action(rig);
  const b = new Action(rig, [0.02, 0.02, 0.3, 0.4, 0.25]);
  a.step(DT);
  b.step(DT);
  return { a: stepLog(a), b: stepLog(b), rig: a.rig.spring };
};

/* sim */
scenes['sim/定数と力の曲線'] = () => ({
  DT,
  FRAME,
  EVERY,
  REP,
  FF,
  FP,
  at: [-1, 0, 0.001, 0.03, 0.1, 0.3, 10].map((t) => [at(FF, t), at(FP, t)]),
});
scenes['sim/forceAt'] = () => {
  const kinds: TouchKind[] = ['forte', 'piano', 'rep'];
  const ts = [-0.1, 0, 0.05, 0.1, 0.2, 0.249, 0.25, 0.26, 0.265, 0.27, 0.3, 0.4, 0.6];
  return Object.fromEntries(kinds.map((k) => [k, ts.map((t) => forceAt(k, t))]));
};
/* 強打 1 回の記録のうち、環境で変わらない部分（入力の力の曲線と、静止の姿勢から決まる値） */
scenes['sim/強打 1 回'] = () => {
  const R = forteRun();
  return { kind: R.kind, n: R.n, rig: R.rig, q0: R.q0, force: R.force };
};
/** チェック（1179 コマ目。バックチェックがハンマーを受け止める）の手前のコマ。ここから後は環境の差が育つ（下の tolerance） */
const PRE = 1170;
scenes['sim/強打 1 回 チェックまで'] = () => {
  const R = forteRun();
  const idx = [0, 1, 50, 150, 300, 600, 1000, 1100];
  return {
    q: R.q.subarray(0, PRE * 5),
    fn: R.fn.subarray(0, PRE * NC),
    idx,
    frames: idx.map((i) => qAt(R, i)),
    contacts: [1, 4, 7, 8, 12, 13].map((c) => [c, idx.map((i) => fnAt(R, i, c))]),
    gap: idx.map((i) => gapAt(R, i)),
    dip: idx.map((i) => dipAt(R, i)),
    speed: [0, 1, 300, 450, 600, 650, 1100].map((i) => headSpeed(R, i)),
  };
};

/* stages */
scenes['stages/説明と名前'] = () => ({ D, NAME });
/* チェックより後は、段階の並びと、静止に戻ったかだけを見る。戻る時刻は環境で 30 ms ほど変わる */
scenes['stages/強打 1 回の出来事と段階'] = () => {
  const R = forteRun();
  const E = events(R),
    L = stages(R, E),
    k = L.findIndex((s) => s.id === 'chk');
  return {
    E: { ...E, reset: E.reset !== null },
    ids: L.map((s) => s.id).join(' '),
    stages: L.slice(0, k + 1).map((s) => row(s.id, s.name, s.t0, s.t1)),
    same: stages(R).length,
  };
};
for (const [name, spec] of Object.entries(SPECS))
  scenes[`stages/手で作った記録 ${name}`] = () => {
    const R = synth(spec);
    const E = events(R);
    return { E, stages: stages(R, E).map((s) => row(s.id, s.t0, s.t1)) };
  };
scenes['stages/stageAt'] = () => {
  const L = stages(synth(SPECS.普通));
  const ids: StageId[] = L.map((s) => s.id);
  return {
    ids,
    at: [-1, 0, 0.0199, 0.02, 0.05, 0.0121, 0.04, 0.1, 0.2, 5].map((t) => stageAt(L, t)),
    empty: stageAt([], 0.1),
  };
};

/* live */
const base = () => {
  const reg = REG0,
    q0 = [...Q_FIG];
  return { reg, rig: rigOf(reg, q0), q0 };
};
/** 押している間の計算の状態。姿勢は数だけの配列にして、配列の大きな値に対する許容で比べる（tolerant.ts） */
const liveState = (L: LiveAction): [string, number[]] => [
  row(L.run.n, L.stage, String(L.held), String(L.done), String(L.pressing), L.action.force),
  Array.from(L.action.q),
];
scenes['live/強く押して離す'] = () => {
  const L = new LiveAction(base(), 'forte');
  const strikes: string[] = [];
  L.onStrike = (s) => strikes.push(row(s.t, s.v, String(s.blocked)));
  const log = [liveState(L)];
  L.down();
  for (let i = 0; i < 7; i++) {
    L.advance(0.01);
    log.push(liveState(L));
  }
  L.up();
  for (let i = 0; i < 3; i++) {
    L.advance(0.015);
    log.push(liveState(L));
  }
  const R = L.toRun();
  return { log, strikes, run: R, E: events(R), stages: stages(R).map((s) => row(s.id, s.t0, s.t1)) };
};
scenes['live/弱く押して早く離す'] = () => {
  const L = new LiveAction(base(), 'piano');
  const log: ReturnType<typeof liveState>[] = [];
  L.down();
  L.advance(0.03);
  log.push(liveState(L));
  L.up();
  log.push(liveState(L));
  L.advance(0.03);
  log.push(liveState(L));
  return log;
};
scenes['live/押し直し'] = () => {
  const L = new LiveAction(base(), 'forte');
  const strikes: string[] = [];
  L.onStrike = (s) => strikes.push(row(s.t, s.v, String(s.blocked)));
  const log: ReturnType<typeof liveState>[] = [];
  const run = (t: number) => {
    L.advance(t);
    log.push(liveState(L));
  };
  L.down();
  run(0.065);
  L.up();
  run(0.02);
  L.down();
  run(0.03);
  L.up();
  run(0.01);
  L.down();
  L.down();
  run(0.01);
  return { log, strikes, n: L.run.n, toRun: [L.toRun().n, L.toRun().q.length, L.toRun().fn.length] };
};
scenes['live/計算の打ち切り'] = () => {
  const L = new LiveAction(base(), 'forte');
  L.down();
  L.advance(0.01, -Infinity);
  const a = liveState(L);
  L.advance(0.01, perfNow() + 1e9);
  const b = liveState(L);
  L.advance(0, Infinity);
  const same = JSON.stringify(liveState(L)) === JSON.stringify(b);
  L.up();
  return { a, b, same, pressing: L.pressing };
};

export default scenes;

/**
 * 接触の力は食い込みに比例して大きいので、sin・cos・tanh の最後のビットの違い（CPU と OS で違う）を育てる。
 * 強打では加速の途中から姿勢が 1e-5 rad ほど違い、チェックの後は静止に戻る時刻まで変わる（チェックの後は値を出さない）。
 * 許容は、超越関数の結果を 1 ulp ずらした 24 回の計算の広がり（標準偏差 σ）の 4 倍を超える切りのよい値にした
 * - 強打のチェックまで: 4σ が配列の最大の 0.65 %（打弦の前後の接触の力）。0.01
 * - 強打の出来事: 4σ が打弦の速さの 0.032 %。0.001
 * - 押している間の計算: 4σ が 0.68 % まで。離すのがチェックの 2 ms 後なので、戻りまで値を残す。0.01
 */
export const tolerance: Tolerances = {
  'sim/強打 1 回 チェックまで': 0.01,
  'stages/強打 1 回の出来事と段階': 0.001,
  'live/強く押して離す': 0.01,
  'live/押し直し': 0.01,
};
