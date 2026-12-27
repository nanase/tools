/** 曲がりながら止まる 1 台の記録。前後の車輪を 1 つずつにまとめたモデルで、滑る向きと逆に摩擦が働く */
import { clamp } from '@lib/num/clamp';
import { type Hitter, Pile } from './pile';
import { grip, type Road, type RoadId } from './road';
import { G, type Phase, Wheel } from './wheel';

export interface CarShot {
  /** ブレーキを掛けてからの時間 [s] */
  t: number;
  /** ブレーキの始まりの重心から見た、重心の位置 [m] と向き [rad] */
  x: number;
  y: number;
  yaw: number;
  /** 車の速さ [m/s] */
  v: number;
  /** 前輪・後輪の外周の速さ [m/s] */
  w: number;
  wr: number;
  /** 前輪の滑り・摩擦係数・圧力 */
  s: number;
  mu: number;
  p: number;
  phase: Phase;
  steer: number;
}
export interface CarRun {
  shots: CarShot[];
  /** 記録の長さ [s]。車が止まった後も、樽が動いている間は続く */
  time: number;
  /** 車が止まった時刻と、止まるまでに前へ進んだ距離 */
  halt: number;
  dist: number;
  /** 圧力を緩めた回数 */
  count: number;
  /** 障害物に当たった時刻と、その直前の速さ [m/s]。当たらなければ null */
  hit: { t: number; v: number } | null;
  /** 樽の位置と向き。当たってから FRAME ごと。当たらなければ初めの 1 つだけ */
  drums: Float32Array[];
}

/** 重心から前後の車軸までと、前の端まで [m] */
const HALF = 1.3;
export const NOSE = 2.05;
/** 隣の車線までの幅 [m] */
export const LANE = 3.3;
/** 樽と路面の摩擦（仮の値） */
const DRAG: Readonly<Record<RoadId, number>> = { dry: 0.5, wet: 0.4, gravel: 0.55, snow: 0.25, ice: 0.1 };
/** 車が止まってから、樽が止まるのを待つ長さの上限 [s] */
const SETTLE = 4;
/** 計算の刻み [s] と、記録する間隔（刻みの数） */
const DT = 0.001;
const KEEP = 5;
/** 樽の記録の間隔 [s] */
export const FRAME = DT * KEEP;
/** 計算を打ち切る長さ [s]。氷の上を 100 km/h から止まるのに 57 秒かかる */
const LONGEST = 120;
const TURN_MAX = 0.32;
/** 向きの変わりにくさ ÷ 重さ [m²] */
const INERTIA = HALF * HALF * 1.05;

/**
 * 障害物までの距離。止まるには少し足りず、よければ避けられる所に置く。
 * 遅い車は隣の車線へ移りきる前に着くので、ABS のある車がよけられる所まで遠ざける
 */
export function gateOf(road: Road, v0: number): number {
  let gate = 0.93 * Math.min(drive(road, v0, true, null).dist, drive(road, v0, false, null).dist);
  while (drive(road, v0, true, gate, true).hit) gate += 0.25;
  return gate;
}

/** gate は、ブレーキの始まりから障害物までの距離。よけないなら null。peek なら、当たるかどうかが分かった所で終える */
export function drive(road: Road, v0: number, abs: boolean, gate: number | null, peek = false): CarRun {
  const front = new Wheel(v0, abs),
    rear = new Wheel(v0, abs),
    shots: CarShot[] = [];
  let x = 0,
    y = 0,
    yaw = 0,
    /* 車から見た、前への速さ・横への速さと、向きの変わる速さ */
    u = v0,
    q = 0,
    r = 0,
    t = 0,
    steer = 0,
    hit: CarRun['hit'] = null,
    n = 0,
    beat = 0;
  const pile = gate === null ? null : new Pile(gate + NOSE, DRAG[road.id]),
    drums: Float32Array[] = pile ? [pile.pose()] : [],
    body: Hitter = { x: 0, y: 0, yaw: 0, vx: 0, vy: 0, r: 0, k: INERTIA },
    /** 接地点が along・side の速さで動くときの、摩擦の前後・左右の成分 */
    force = (w: Wheel, along: number, side: number): readonly [number, number, number] => {
      const V = Math.hypot(along, side);
      if (V < 0.05) return [0, 0, 0];
      const sx = (along - w.w) / V,
        sy = side / V,
        S = Math.hypot(sx, sy);
      if (S < 1e-6) return [0, 0, 0];
      const m = grip(road, Math.min(1, S));
      return [(m * sx) / S, (m * sy) / S, m];
    };
  while (t < LONGEST) {
    const V = Math.hypot(u, q);
    if (V < 0.12) break;
    if (gate !== null) {
      /* 少し先の位置が、隣の車線の中央へ来るように切る */
      const look = Math.max(4, V * (0.5 + 0.06 / road.peak)),
        aim = Math.atan2(LANE - (y + look * Math.sin(yaw)), look),
        /* 路面の頂上の滑りを超えないよう、進む向きから切る角を抑える */
        way = Math.atan2(q + r * HALF, Math.max(1, u)),
        lim = Math.min(0.2, road.best * 1.1),
        goal = t < 0.12 ? 0 : clamp(clamp(aim - yaw * 0.6 - r * 0.25, -TURN_MAX, TURN_MAX), way - lim, way + lim);
      steer += clamp(goal - steer, -3 * DT, 3 * DT);
    }
    const c = Math.cos(steer),
      s = Math.sin(steer),
      qf = q + r * HALF,
      af = u * c + qf * s,
      [fx, fy, mu] = force(front, af, qf * c - u * s),
      [rx, ry] = force(rear, u, q - r * HALF);
    if (n++ % KEEP === 0)
      shots.push({
        t,
        x,
        y,
        yaw,
        v: V,
        w: front.w,
        wr: rear.w,
        s: front.slip(af),
        mu,
        p: front.p,
        phase: front.phase,
        steer,
      });
    front.control(af, DT, 1, fx);
    rear.control(u, DT, 1, rx);
    front.spin(af, DT, fx);
    rear.spin(u, DT, rx);
    const g = G / 2,
      side = fx * s + fy * c,
      ax = -g * (fx * c - fy * s + rx),
      ay = -g * (side + ry),
      du = (ax + r * q) * DT,
      dq = (ay - r * u) * DT;
    u = Math.max(0, u + du);
    q += dq;
    r += ((-g * HALF * (side - ry)) / INERTIA) * DT;
    if (V < 1) {
      q *= 0.99;
      r *= 0.99;
    }
    yaw += r * DT;
    const co = Math.cos(yaw),
      si = Math.sin(yaw);
    x += (u * co - q * si) * DT;
    y += (u * si + q * co) * DT;
    t += DT;
    if (!pile) continue;
    Object.assign(body, { x, y, yaw, vx: u * co - q * si, vy: u * si + q * co, r });
    if (!hit && pile.touches(body)) hit = { t, v: Math.hypot(u, q) };
    if (!hit) continue;
    if (peek) break;
    pile.step(DT, body);
    u = Math.max(0, body.vx * co + body.vy * si);
    q = -body.vx * si + body.vy * co;
    r = body.r;
    if (++beat % KEEP === 0) drums.push(pile.pose());
  }
  const halt = t;
  if (pile && hit && !peek) {
    /* 止まった車は動かない物として扱う */
    Object.assign(body, { x, y, yaw, vx: 0, vy: 0, r: 0 });
    while (!pile.still() && t < halt + SETTLE) {
      pile.step(DT, body);
      body.vx = body.vy = body.r = 0;
      t += DT;
      if (++beat % KEEP === 0) drums.push(pile.pose());
    }
    drums.push(pile.pose());
  }
  shots.push({ ...shots[shots.length - 1], t: halt, x, y, yaw, v: 0, w: 0, wr: 0, s: 0, mu: 0 });
  return { shots, time: t, halt, dist: x, count: front.count, hit, drums };
}
