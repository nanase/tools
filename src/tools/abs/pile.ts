/**
 * 積んだ空の樽と、ぶつかった車の動き。樽は 1 つずつ剛体として動き、車とは運動量をやり取りする。
 * 樽どうしの当たりは球で、車・路面との当たりは縁と側面の点で近似する。乱数は種を固定し、毎回同じに散る。
 * 1 回の走りで数万歩進めるので、途中の値を配列にせず数のまま扱う
 */
import { mulberry32 } from '@lib/num/rng';

/** 樽の半径と高さの半分 [m]、1 つの重さ [kg]、車の重さ [kg] */
export const DRUM_R = 0.28;
export const DRUM_H = 0.29;
const DRUM_M = 10;
const CAR_M = 1300;
const G = 9.81;
/** 跳ね返り（車・樽・路面）と摩擦（車・樽どうし）。どれも仮の値 */
const E_CAR = 0.18;
const E_DRUM = 0.25;
const E_ROAD = 0.3;
const MU_CAR = 0.3;
const MU_DRUM = 0.25;
/** 車の上の面は、左右へ傾いた滑りやすい面とみなす。平らにすると、滑る路面で樽が載ったまま運ばれる */
const LEAN = 0.45;
const MU_TOP = 0.05;
/** 当たりの繰り返しの回数と、めり込みを戻す割合 */
const ITER = 6;
const PUSH = 0.12;
/** 下から 3・2・1 と積む */
const ROWS = [3, 2, 1] as const;
export const DRUMS = 6;
/** 1 つの樽の記録の長さ。位置 3・向き 4 */
export const POSE = 7;

/** 車の横から見た輪郭 [x, z]。凸の形を 2 つ重ねる（車体と、窓のある所） */
const HULLS: readonly { ps: readonly (readonly [number, number])[]; half: number }[] = [
  {
    half: 0.85,
    ps: [
      [2.05, 0.18],
      [2.12, 0.52],
      [2.0, 0.7],
      [1.55, 0.8],
      [0.9, 0.9],
      [-2.12, 0.92],
      [-2.2, 0.62],
      [-2.14, 0.18],
    ],
  },
  {
    half: 0.74,
    ps: [
      [1.02, 0.86],
      [0.28, 1.33],
      [-0.1, 1.41],
      [-0.75, 1.4],
      [-1.25, 1.24],
      [-1.78, 0.9],
    ],
  },
];
/** 輪郭の辺ごとの、外向きの向きと原点からの距離 */
const PLANES = HULLS.map(({ half, ps }) => ({
  half,
  edges: ps.map(([x, z], i) => {
    const [u, w] = ps[(i + 1) % ps.length],
      l = Math.hypot(u - x, w - z),
      /* 前から上へ回る並びなので、外は進む向きの右 */
      nx = (w - z) / l,
      nz = -(u - x) / l;
    return { nx, nz, k: nx * x + nz * z };
  }),
}));

/** shell が返す、車体の面の外向きの向き */
let faceX = 0,
  faceY = 0,
  faceZ = 0;
/** 車から見た点の、車体の面までの距離（中が負）。角の外側は、いちばん離れた面で代える */
function shell(x: number, y: number, z: number): number {
  let best = 9;
  for (const { half, edges } of PLANES) {
    let d = Math.abs(y) - half,
      nx = 0,
      ny = y < 0 ? -1 : 1,
      nz = 0;
    for (const e of edges) {
      const f = e.nx * x + e.nz * z - e.k;
      if (f > d) {
        d = f;
        nx = e.nx;
        ny = 0;
        nz = e.nz;
      }
    }
    if (d < best) {
      best = d;
      faceX = nx;
      faceY = ny;
      faceZ = nz;
    }
  }
  return best;
}

/** 車の位置と速さ（路面の座標）。当たるたびに書き換える */
export interface Hitter {
  x: number;
  y: number;
  yaw: number;
  vx: number;
  vy: number;
  r: number;
  /** 向きの変わりにくさ ÷ 重さ [m²] */
  k: number;
}

/** 軸のまわりと、横倒しの向きの、回りにくさ ÷ 重さ [m²]。胴と両方のふたを合わせた近似 */
const IA = 0.7 * DRUM_R ** 2;
const IT = 0.42 * DRUM_R ** 2 + (2 * DRUM_H) ** 2 / 9;
const IC = 1 / IA - 1 / IT;

class Drum {
  vx = 0;
  vy = 0;
  vz = 0;
  /** 回る速さ */
  wx = 0;
  wy = 0;
  wz = 0;
  /** 軸の向き。元は上 */
  ax = 0;
  ay = 0;
  az = 1;
  /** 上下の縁の 4 点ずつ（中心からの位置） */
  readonly rim = new Float64Array(24);
  /** この歩で路面に触れたか */
  down = false;

  constructor(
    public x: number,
    public y: number,
    public z: number,
    /** 向き（w, x, y, z） */
    public qw: number,
    public qx: number,
    public qy: number,
    public qz: number,
    readonly mu: number,
  ) {}

  /** 向きから、軸と縁の点を求める。縁の 1 つ目がいちばん低い */
  turn(): void {
    const { qw, qx, qy, qz, rim } = this;
    this.ax = 2 * (qx * qz + qw * qy);
    this.ay = 2 * (qy * qz - qw * qx);
    this.az = 1 - 2 * (qx * qx + qy * qy);
    const { ax, ay, az } = this,
      f = Math.hypot(ax, ay),
      dx = f < 1e-4 ? 1 : (az * ax) / f,
      dy = f < 1e-4 ? 0 : (az * ay) / f,
      dz = f < 1e-4 ? 0 : -f,
      ex = ay * dz - az * dy,
      ey = az * dx - ax * dz,
      ez = ax * dy - ay * dx;
    for (let s = 0; s < 2; s++) {
      const h = s ? DRUM_H : -DRUM_H;
      for (let i = 0; i < 4; i++) {
        const k = (i % 2 ? -1 : 1) * DRUM_R,
          o = s * 12 + i * 3;
        rim[o] = ax * h + (i < 2 ? dx : ex) * k;
        rim[o + 1] = ay * h + (i < 2 ? dy : ey) * k;
        rim[o + 2] = az * h + (i < 2 ? dz : ez) * k;
      }
    }
  }

  /** 点 r を向き u に押したときの、重さ 1 kg あたりの動きやすさ */
  free(rx: number, ry: number, rz: number, ux: number, uy: number, uz: number): number {
    const tx = ry * uz - rz * uy,
      ty = rz * ux - rx * uz,
      tz = rx * uy - ry * ux,
      k = this.ax * tx + this.ay * ty + this.az * tz;
    return (1 + (tx * tx + ty * ty + tz * tz) / IT + k * k * IC) / DRUM_M;
  }

  /** 点 r に、向き u・大きさ j の力積を加える */
  push(rx: number, ry: number, rz: number, ux: number, uy: number, uz: number, j: number): void {
    const { ax, ay, az } = this,
      tx = ry * uz - rz * uy,
      ty = rz * ux - rx * uz,
      tz = rx * uy - ry * ux,
      c = (ax * tx + ay * ty + az * tz) * IC,
      k = j / DRUM_M;
    this.vx += ux * k;
    this.vy += uy * k;
    this.vz += uz * k;
    this.wx += (tx / IT + ax * c) * k;
    this.wy += (ty / IT + ay * c) * k;
    this.wz += (tz / IT + az * c) * k;
  }

  move(dt: number): void {
    if (this.down) {
      /* 転がりへの抵抗。空の樽は縁の輪で転がり、すぐに止まる */
      const w = Math.hypot(this.wx, this.wy, this.wz),
        k = w > 0 ? Math.max(0, w - (0.9 * w + 5) * dt) / w : 0;
      this.wx *= k;
      this.wy *= k;
      this.wz *= k;
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.z += this.vz * dt;
    const { qw: w, qx: x, qy: y, qz: z, wx: a, wy: b, wz: e } = this,
      h = dt / 2,
      nw = w - h * (a * x + b * y + e * z),
      nx = x + h * (a * w + b * z - e * y),
      ny = y + h * (b * w + e * x - a * z),
      nz = z + h * (e * w + a * y - b * x),
      l = Math.hypot(nw, nx, ny, nz);
    this.qw = nw / l;
    this.qx = nx / l;
    this.qy = ny / l;
    this.qz = nz / l;
  }
}

/** 当たった後の、面から離れる速さ。深くめり込んでいれば、少しずつ押し戻す */
const leave = (vn: number, e: number, deep: number, push: number): number =>
  Math.max(vn < -0.4 ? -e * vn : 0, Math.min(1.2, Math.max(0, deep - 0.004) * push));

/** 樽の点 r が、向き m の面に当たる。m は相手から樽へ向く。car があれば、同じ大きさの力積を車へ返す */
function bump(
  d: Drum,
  rx: number,
  ry: number,
  rz: number,
  mx: number,
  my: number,
  mz: number,
  deep: number,
  e: number,
  mu: number,
  push: number,
  car: Hitter | null,
): void {
  const cx = car ? d.x + rx - car.x : 0,
    cy = car ? d.y + ry - car.y : 0;
  let vx = d.vx + d.wy * rz - d.wz * ry,
    vy = d.vy + d.wz * rx - d.wx * rz;
  const vz = d.vz + d.wx * ry - d.wy * rx;
  if (car) {
    vx -= car.vx - car.r * cy;
    vy -= car.vy + car.r * cx;
  }
  const free = (ux: number, uy: number, uz: number): number => {
      const k = d.free(rx, ry, rz, ux, uy, uz);
      if (!car) return k;
      const s = cx * uy - cy * ux;
      return k + (ux * ux + uy * uy + (s * s) / car.k) / CAR_M;
    },
    give = (ux: number, uy: number, uz: number, j: number): void => {
      d.push(rx, ry, rz, ux, uy, uz, j);
      if (!car) return;
      car.vx -= (ux * j) / CAR_M;
      car.vy -= (uy * j) / CAR_M;
      car.r -= ((cx * uy - cy * ux) * j) / (CAR_M * car.k);
    },
    vn = vx * mx + vy * my + vz * mz,
    j = (leave(vn, e, deep, push) - vn) / free(mx, my, mz);
  if (j <= 0) return;
  give(mx, my, mz, j);
  const sx = vx - mx * vn,
    sy = vy - my * vn,
    sz = vz - mz * vn,
    l = Math.hypot(sx, sy, sz);
  if (l < 1e-4) return;
  const ux = -sx / l,
    uy = -sy / l,
    uz = -sz / l;
  give(ux, uy, uz, Math.min(mu * j, l / free(ux, uy, uz)));
}

/** 樽どうしの当たり */
function pair(p: Drum, q: Drum, push: number, first: boolean): void {
  const ex = p.x - q.x,
    ey = p.y - q.y,
    ez = p.z - q.z,
    gap = Math.hypot(ex, ey, ez);
  if (gap > 2 * DRUM_R || gap < 1e-6) return;
  const mx = ex / gap,
    my = ey / gap,
    mz = ez / gap,
    rx = mx * DRUM_R,
    ry = my * DRUM_R,
    rz = mz * DRUM_R,
    ox = p.wx + q.wx,
    oy = p.wy + q.wy,
    oz = p.wz + q.wz,
    vx = p.vx - q.vx - (oy * rz - oz * ry),
    vy = p.vy - q.vy - (oz * rx - ox * rz),
    vz = p.vz - q.vz - (ox * ry - oy * rx),
    vn = vx * mx + vy * my + vz * mz,
    j = ((leave(vn, first ? E_DRUM : 0, 2 * DRUM_R - gap, push) - vn) * DRUM_M) / 2;
  if (j <= 0) return;
  const give = (ux: number, uy: number, uz: number, k: number): void => {
    p.push(-rx, -ry, -rz, ux, uy, uz, k);
    q.push(rx, ry, rz, ux, uy, uz, -k);
  };
  give(mx, my, mz, j);
  const sx = vx - mx * vn,
    sy = vy - my * vn,
    sz = vz - mz * vn,
    l = Math.hypot(sx, sy, sz);
  if (l < 1e-4) return;
  const ux = -sx / l,
    uy = -sy / l,
    uz = -sz / l;
  give(ux, uy, uz, Math.min(MU_DRUM * j, l / (p.free(-rx, -ry, -rz, ux, uy, uz) + q.free(rx, ry, rz, ux, uy, uz))));
}

const SIDES = [-0.85, -0.45, 0, 0.45, 0.85] as const;

/** 車と、近くにある樽の当たり */
function strike(d: Drum, c: Hitter, push: number, first: boolean): void {
  const co = Math.cos(c.yaw),
    si = Math.sin(c.yaw),
    dx = d.x - c.x,
    dy = d.y - c.y,
    lx = dx * co + dy * si,
    ly = -dx * si + dy * co;
  if (Math.abs(lx) > 3 || Math.abs(ly) > 1.6) return;
  /* 中心から r の点が、半径 rad の球として車体に触れるか */
  const hit = (rx: number, ry: number, rz: number, rad: number): void => {
    const x = lx + rx * co + ry * si,
      y = ly - rx * si + ry * co,
      gap = shell(x, y, d.z + rz) - rad;
    if (gap > 0) return;
    const top = faceZ > 0.5;
    if (top) {
      const s = y < 0 ? -LEAN : LEAN,
        l = Math.hypot(1, LEAN);
      faceX /= l;
      faceY = s / l;
      faceZ /= l;
    }
    const mx = faceX * co - faceY * si,
      my = faceX * si + faceY * co,
      mz = faceZ;
    bump(
      d,
      rx - mx * rad,
      ry - my * rad,
      rz - mz * rad,
      mx,
      my,
      mz,
      -gap,
      first ? E_CAR : 0,
      top ? MU_TOP : MU_CAR,
      push,
      c,
    );
  };
  /* 芯の球と、車に向いた側面の線。車のいちばん出た所（高さ 0.52 m）で当たるので、樽は前へ倒れる */
  hit(0, 0, 0, DRUM_R * 0.7);
  shell(lx, ly, d.z);
  const mx = -(faceX * co - faceY * si),
    my = -(faceX * si + faceY * co),
    mz = -faceZ,
    { ax, ay, az, rim } = d,
    k = mx * ax + my * ay + mz * az,
    sx = mx - ax * k,
    sy = my - ay * k,
    sz = mz - az * k,
    l = Math.hypot(sx, sy, sz);
  if (l > 0.05)
    for (const s of SIDES) {
      const h = DRUM_H * s,
        r = DRUM_R / l;
      hit(ax * h + sx * r, ay * h + sy * r, az * h + sz * r, 0);
    }
  for (let i = 0; i < 24; i += 3) hit(rim[i], rim[i + 1], rim[i + 2], 0);
}

export class Pile {
  private readonly drums: Drum[] = [];
  private tick = 0;
  private asleep = false;

  /** at は手前の面の位置、ground は樽と路面の摩擦 */
  constructor(
    at: number,
    private readonly ground: number,
    seed = 7,
  ) {
    const rnd = mulberry32(seed),
      step = 2 * DRUM_R + 0.01;
    ROWS.forEach((n, row) => {
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI,
          x = at + DRUM_R + (rnd() - 0.5) * 0.03,
          y = (i - (n - 1) / 2) * step + (rnd() - 0.5) * 0.02;
        this.drums.push(new Drum(x, y, DRUM_H * (1 + 2 * row), Math.cos(a), 0, 0, Math.sin(a), 0.85 + 0.3 * rnd()));
      }
    });
  }

  /** 車が触れているか */
  touches(c: Hitter): boolean {
    const co = Math.cos(c.yaw),
      si = Math.sin(c.yaw);
    return this.drums.some((d) => {
      const dx = d.x - c.x,
        dy = d.y - c.y;
      return shell(dx * co + dy * si, -dx * si + dy * co, d.z) < DRUM_R;
    });
  }

  /** すべて止まったか */
  still(): boolean {
    return this.drums.every((d) => Math.hypot(d.vx, d.vy, d.vz) < 0.05 && Math.hypot(d.wx, d.wy, d.wz) < 0.15);
  }

  step(dt: number, c: Hitter): void {
    /* すべて止まり、車も離れている間は休む */
    if (this.tick++ % 40 === 0) this.asleep = this.tick > 200 && this.still() && !this.touches(c);
    if (this.asleep) return;
    const { drums } = this,
      push = PUSH / dt;
    for (const d of drums) {
      d.vz -= G * dt;
      d.down = false;
      d.turn();
    }
    for (let it = 0; it < ITER; it++) {
      const first = it === 0;
      for (const d of drums) {
        strike(d, c, push, first);
        const { rim } = d;
        for (let i = 0; i < 24; i += 3) {
          const z = d.z + rim[i + 2];
          if (z > 0) continue;
          d.down = true;
          bump(d, rim[i], rim[i + 1], rim[i + 2], 0, 0, 1, -z, first ? E_ROAD : 0, this.ground * d.mu, push, null);
        }
      }
      for (let i = 0; i < drums.length; i++)
        for (let j = i + 1; j < drums.length; j++) pair(drums[i], drums[j], push, first);
    }
    for (const d of drums) d.move(dt);
  }

  /** 位置 3・向き 4 を、樽の順に並べる */
  pose(): Float32Array {
    const o = new Float32Array(DRUMS * POSE);
    this.drums.forEach((d, i) => {
      o.set([d.x, d.y, d.z, d.qw, d.qx, d.qy, d.qz], i * POSE);
    });
    return o;
  }
}
