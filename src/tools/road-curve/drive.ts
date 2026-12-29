/**
 * 車線の中央をたどる 1 台の走りの計算。運転手は、いまいる所の曲がりに合わせてハンドルを切る。
 * カーブの手前から先に切り始めることはしないので、曲がりが急に変わる所では、切り終えるまでの間に外へずれる。
 * 車は、前輪の角度で決まる円の上を走る 1 つの点として扱い、横向きの力はタイヤの限界で頭打ちにする
 */
import { clamp } from '@lib/num/clamp';
import { Line, type Spec } from './line';

/** 重力の加速度 [m/s²] */
export const G = 9.81;
/** 車線の幅・車の幅の半分・前後の車輪の間隔 [m] */
export const LANE = 3.5,
  HALF = 0.86,
  BASE = 2.7;
/** ハンドルを回した角度が、前輪の角度の何倍か */
export const RATIO = 15;
/** 車体が白線に掛かるずれ [m] */
export const EDGE = LANE / 2 - HALF;
/** 計算の間隔 [s] と、何回に 1 回記録するか */
const DT = 1 / 200,
  EVERY = 4;
/** 記録の間隔 [s] */
export const FRAME = DT * EVERY;
/** 調べる速度の上限 [km/h] */
export const FASTEST = 160;

export type Pace = 'keep' | 'slow';
export interface Cond {
  /** 速度 [m/s] */
  v: number;
  /** タイヤと路面の摩擦係数 */
  mu: number;
  pace: Pace;
  /** ハンドルを切り終えるまで [s] */
  hand: number;
}
export interface Shot {
  x: number;
  y: number;
  /** 進む向き [rad] */
  h: number;
  /** 道に沿った距離 [m]。カーブの入口が 0 */
  s: number;
  /** 車線の中央からのずれ [m]。右が正 */
  e: number;
  v: number;
  /** 横向きの加速度 [m/s²]。右が正 */
  ay: number;
  /** ハンドルの角度 [°]。右が正 */
  wheel: number;
  /** 減速 [m/s²] */
  brake: number;
  /** 吊るした飾りの振れた角・車体の傾き [rad] */
  hang: number;
  roll: number;
}
export interface Run {
  line: Line;
  /** 記録を始めてからカーブの入口に着くまで [s] */
  lead: number;
  shots: Shot[];
  /** 記録の長さ [s] */
  time: number;
  /** 遠心力 [G]・1 秒あたりに増える遠心力 [G/s]・ハンドルを切る速さ [°/s] の最大 */
  g: number;
  jerk: number;
  rate: number;
  /** 車線の中央からのずれの最大 [m] */
  off: number;
  /** 白線の中を走れる速度の上限と、曲がり始める速度 [km/h] */
  top: number;
  enter: number;
  /** ブレーキを使ったか */
  braked: boolean;
}

/** 吊るした飾り: 長さ [m] から決まる揺れの速さ [rad/s] と、減り方 */
const HANG_W = Math.sqrt(G / 0.22),
  HANG_Z = 0.09;
/** 車体の傾き: 揺れの速さ・減り方・1 G で傾く角 [rad] */
const ROLL_W = 7.5,
  ROLL_Z = 0.35,
  ROLL_G = 0.075;
/** カーブの手前と、止まるときの減速 [m/s²]。BRAKE_UP は踏み込む速さ [m/s³] */
const BRAKE = 2.5,
  HALT = 3,
  BRAKE_UP = 10;
/** 車線の中央へ戻る速さ [1/s] と、戻り方の減り方 */
const FOLLOW = 0.95,
  DAMP = 0.9;
/** ハンドルの応答の速さ × 切り終えるまでの時間。2 次遅れが目標の 98% に届くまで */
const SETTLE = 5.8;

interface Trace {
  shots: Shot[];
  off: number;
  braked: boolean;
  time: number;
}
/**
 * 走りを計算する。goal は手前で減速するときの目標の速さ [m/s]、lead はカーブの入口の何秒前から始めるか。
 * look が真なら、白線の中を走れるかだけを調べる（大きく外れたら打ち切る）
 */
function sim(line: Line, c: Cond, goal: number, lead: number, look: boolean): Trace {
  const shots: Shot[] = [],
    safe = Math.sqrt(0.72 * c.mu * G * line.minR),
    om = c.hand > 0.02 ? SETTLE / c.hand : 0,
    /* 曲がり終わってから 3.2 秒走ったら終わる */
    goalS = line.len + 3.2 * c.v;
  let { x, y, h } = line.at(-lead * c.v),
    s = -lead * c.v,
    v = c.v,
    /* 切っているハンドルの曲率と、その変わる速さ */
    ks = 0,
    kd = 0,
    brake = 0,
    hang = 0,
    hangV = 0,
    roll = 0,
    rollV = 0,
    off = 0,
    braked = false,
    out = false,
    halt = false,
    rest = 0,
    t = 0;
  for (let i = 0; t < 130 && (s < goalS || (!look && out)) && rest < 1.2; t += DT, i++) {
    const p = line.at(s),
      dh = h - p.h,
      e = -Math.sin(p.h) * (x - p.x) + Math.cos(p.h) * (y - p.y);
    off = Math.max(off, Math.abs(e));
    if (look && off > 14) break;
    if (Math.abs(e) > EDGE + 0.5 && v > safe) out = true;
    /* 大きく離れたら、平らな所でそのまま止まる */
    if (Math.abs(e) > 9) halt = true;
    /* 速さ: カーブの手前で落とすか、白線を出てから落とす */
    let want = 0;
    if (c.pace === 'slow' && v > goal + brake ** 2 / (2 * BRAKE_UP) && s < 2)
      want = s > -(v * v - goal * goal) / (2 * BRAKE) - v * 0.45 ? BRAKE : 0;
    if (halt) {
      want = v > 0 ? HALT : 0;
      if (v <= 0) rest += DT;
    } else if (out) {
      if (v > safe) want = HALT;
      else if (Math.abs(e) < 0.4) out = false;
    }
    brake = halt ? want : brake + clamp(want - brake, -BRAKE_UP * DT, BRAKE_UP * DT);
    if (brake < 1e-6) brake = 0;
    else {
      braked = true;
      v = Math.max(halt ? 0 : 1, v - brake * DT);
    }
    /* ハンドル: 道の曲がりに、ずれを戻す分を足す */
    const vv = Math.max(9, v * v),
      back = -Math.sign(e) * Math.min(2.6, (FOLLOW / (2 * DAMP)) * Math.abs(e)),
      grip = Math.sqrt(Math.max(0.04, (c.mu * G) ** 2 - brake ** 2)) / vv,
      cmd = clamp(p.k + (2 * DAMP * FOLLOW * (back - v * Math.sin(dh))) / vv, -1.3 * grip, 1.3 * grip);
    if (om) {
      kd += (om * om * (cmd - ks) - 2 * om * kd) * DT;
      ks += kd * DT;
    } else ks = cmd;
    const k = clamp(ks, -grip, grip),
      ay = k * v * v;
    h += k * v * DT;
    x += Math.cos(h) * v * DT;
    y += Math.sin(h) * v * DT;
    s += (v * Math.cos(dh) * DT) / Math.max(0.2, 1 - p.k * e);
    /* 飾りと車体は外側へ傾く */
    hangV += (HANG_W ** 2 * ((ay / G) * Math.cos(hang) - Math.sin(hang)) - 2 * HANG_Z * HANG_W * hangV) * DT;
    hang += hangV * DT;
    rollV += (ROLL_W ** 2 * ((ROLL_G * ay) / G - roll) - 2 * ROLL_Z * ROLL_W * rollV) * DT;
    roll += rollV * DT;
    if (i % EVERY === 0) shots.push({ x, y, h, s, e, v, ay, wheel: wheelOf(ks), brake, hang, roll });
  }
  return { shots, off, braked, time: t };
}

/** 曲率 k [1/m] で曲がるためのハンドルの角度 [°] */
export const wheelOf = (k: number): number => (RATIO * Math.atan(BASE * k) * 180) / Math.PI;

/** 速度を落とさずに白線の中を走れる速度の上限 [km/h]。FASTEST で打ち切る */
export function topSpeed(line: Line, mu: number, hand: number): number {
  const ok = (kmh: number): boolean =>
    sim(line, { v: kmh / 3.6, mu, pace: 'keep', hand }, 0, 0.3, true).off < EDGE - 0.02;
  if (ok(FASTEST)) return FASTEST;
  let a = 15,
    b = FASTEST;
  while (b - a > 0.5) {
    const m = (a + b) / 2;
    if (ok(m)) a = m;
    else b = m;
  }
  return Math.floor(a);
}

/** 値の変わる速さの最大。0.1 秒の間の変化から求める */
function fastest(shots: readonly Shot[], f: (s: Shot) => number): number {
  const n = Math.round(0.1 / FRAME);
  let m = 0;
  for (let i = n; i < shots.length; i++) m = Math.max(m, Math.abs(f(shots[i]) - f(shots[i - n])));
  return m / (n * FRAME);
}

/** カーブの入口を通る時刻。記録の初めから数える [s] */
function arrival(shots: readonly Shot[]): number {
  const i = shots.findIndex((s) => s.s >= 0);
  if (i < 1) return 0;
  const a = shots[i - 1].s;
  return (i - 1 + a / (a - shots[i].s)) * FRAME;
}

export function drive(spec: Spec, c: Cond): Run {
  const line = new Line(spec),
    top = topSpeed(line, c.mu, c.hand),
    /* 0.001 は、km/h に戻すときの丸めの誤差の分 */
    slow = c.pace === 'slow' && c.v * 3.6 > top + 0.001,
    /* 上限より少し遅く曲がり始める */
    goal = slow ? Math.min(c.v, Math.max(4, (top * 0.88) / 3.6)) : c.v,
    before = Math.max(3, slow ? (c.v ** 2 - goal ** 2) / (2 * BRAKE) / c.v + 2.4 : 0),
    { shots, off, braked, time } = sim(line, { ...c, pace: slow ? 'slow' : 'keep' }, goal, before, false);
  return {
    line,
    lead: arrival(shots),
    shots,
    time,
    g: shots.reduce((m, s) => Math.max(m, Math.abs(s.ay)), 0) / G,
    jerk: fastest(shots, (s) => s.ay) / G,
    rate: fastest(shots, (s) => s.wheel),
    off,
    top,
    enter: goal * 3.6,
    braked,
  };
}

const MOVING = ['x', 'y', 'h', 's', 'e', 'v', 'ay', 'wheel', 'brake', 'hang', 'roll'] as const;
/** 入口から t 秒の姿と、その手前の記録の番号。記録の後は、まっすぐ走り続ける */
export function shotAt(r: Run, t: number): { shot: Shot; i: number } {
  const f = Math.max(0, (t + r.lead) / FRAME),
    n = r.shots.length - 1,
    i = Math.min(n, Math.floor(f)),
    a = r.shots[i];
  if (i >= n) {
    const d = (f - n) * FRAME * a.v;
    return { i: n, shot: { ...a, x: a.x + Math.cos(a.h) * d, y: a.y + Math.sin(a.h) * d, s: a.s + d } };
  }
  const b = r.shots[i + 1],
    shot = { ...a };
  for (const k of MOVING) shot[k] = a[k] + (b[k] - a[k]) * (f - i);
  return { i, shot };
}

/** 入口の時刻を 0 にそろえた 2 台の走り */
export interface Pair {
  runs: readonly Run[];
  /** 流す時刻の範囲 [s] */
  t0: number;
  t1: number;
}
export function pair(specs: readonly Spec[], c: Cond): Pair {
  const runs = specs.map((s) => drive(s, c)),
    t0 = -Math.min(...runs.map((r) => r.lead)),
    t1 = Math.max(...runs.map((r) => r.time - r.lead));
  /* 先に終わった車も、同じ時刻まで走り続ける。傾きや揺れは落ち着かせる */
  for (const r of runs)
    for (let k = r.shots.length; k * FRAME - r.lead < t1; k++) {
      const { shot } = shotAt(r, k * FRAME - r.lead);
      for (const n of ['ay', 'wheel', 'hang', 'roll'] as const) shot[n] *= 0.96;
      r.shots.push(shot);
    }
  return { runs, t0, t1 };
}
