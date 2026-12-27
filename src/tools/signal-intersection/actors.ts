/** 動く物の立体: 車・歩行者・信号のランプ。車は前輪の所が原点で、前が x・右が y */
import { type Palette, type RGB, rgb, tone } from '@lib/street/colors';
import { type Mesh, type Place, type Point, placed } from '@lib/street/mesh';
import { type Car, SPEC, signals, tail, type Walker } from './driving';
import { laneMoves } from './ground';
import { ARMS, armPoint, LANE, type Road, TAU } from './road';
import type { Lamp, Plan } from './signal';
import type { Head, WalkHead } from './town';

const TYRE = rgb('#1a1f21');
const DARK = rgb('#1b1f22');
const BRAKE = rgb('#ff3322');
const TAIL = rgb('#8e2018');
const HEAD = rgb('#fff6d8');
const AMBER = rgb('#ffa51f');
const HELMET = rgb('#e9ebe7');
const HAIR = rgb('#3a2f28');
export const LAMP: Readonly<Record<Lamp, RGB>> = { G: rgb('#19d3a2'), Y: rgb('#ffc21a'), R: rgb('#ff3b30') };
const OFF: Readonly<Record<Lamp, RGB>> = { G: rgb('#1c3f38'), Y: rgb('#4a3d18'), R: rgb('#4a201d') };
const BLINK_HZ = 1.5;

function wheel(m: Mesh, at: Place, x: number, y0: number, y1: number, r: number): void {
  const N = 7,
    p = (i: number, y: number): Point => {
      const a = (i / N) * TAU;
      return at(x + r * Math.cos(a), y, r + r * Math.sin(a));
    };
  for (let i = 0; i < N; i++) {
    m.quad(p(i, y0), p(i + 1, y0), p(i + 1, y1), p(i, y1), TYRE);
    m.tri(at(x, y0, r), p(i, y0), p(i + 1, y0), TYRE);
    m.tri(at(x, y1, r), p(i, y1), p(i + 1, y1), TYRE);
  }
}

function lamp(m: Mesh, at: Place, x: number, y0: number, y1: number, z0: number, z1: number, c: RGB): void {
  m.quad(at(x, y0, z0), at(x, y1, z0), at(x, y1, z1), at(x, y0, z1), c, true);
}

function addBike(m: Mesh, at: Place, x0: number, x1: number, body: RGB, brake: RGB, blink: number): void {
  wheel(m, at, x0 + 0.3, -0.06, 0.06, 0.3);
  wheel(m, at, x1 - 0.3, -0.06, 0.06, 0.3);
  m.box(at, [x0 + 0.35, x1 - 0.45, -0.13, 0.13], 0.42, 0.78, body);
  m.box(at, [x1 - 0.72, x1 - 0.62, -0.36, 0.36], 1.06, 1.13, DARK);
  m.block(at, 0.85, [-1.05, -0.55, -0.2, 0.2], 1.45, [-0.85, -0.4, -0.24, 0.24], body);
  m.ball(at, -0.55, 0, 1.68, 0.19, HELMET, 6, 4);
  m.box(at, [-0.6, 0.05, -0.32, -0.2], 1.05, 1.17, body);
  m.box(at, [-0.6, 0.05, 0.2, 0.32], 1.05, 1.17, body);
  lamp(m, at, x0 - 0.01, -0.08, 0.08, 0.6, 0.74, brake);
  if (blink) lamp(m, at, x0 - 0.02, blink * 0.12, blink * 0.28, 0.6, 0.74, AMBER);
}

function addBus(m: Mesh, at: Place, x0: number, x1: number, w: number, p: Palette): void {
  const { bus, glass } = p.rgb,
    band = p.rgb['bus-2'];
  m.box(at, [x0, x1, -w, w], 0.35, 1.25, bus);
  m.box(at, [x0, x1, -w, w], 1.25, 1.4, band);
  m.box(at, [x0 + 0.05, x1 - 0.02, -w + 0.03, w - 0.03], 1.4, 2.45, glass);
  m.box(at, [x0, x1, -w, w], 2.45, 2.95, tone(bus, 1.12), bus);
  m.box(at, [x0 + 1.5, x0 + 4.2, -0.8, 0.8], 2.95, 3.2, band);
}

function addSedan(m: Mesh, at: Place, x0: number, x1: number, w: number, body: RGB, glass: RGB): void {
  m.block(at, 0.28, [x0 + 0.04, x1 - 0.04, -w, w], 0.62, [x0, x1, -w, w], body);
  m.block(at, 0.62, [x0, x1, -w, w], 0.88, [x0 + 0.1, x1 - 0.28, -w + 0.06, w - 0.06], body);
  m.block(
    at,
    0.88,
    [x0 + 0.42, -0.05, -w + 0.12, w - 0.12],
    1.4,
    [x0 + 0.95, -0.82, -w + 0.27, w - 0.27],
    tone(body, 1.04),
    glass,
  );
}

export function addCar(m: Mesh, c: Car, a: number, t: number, p: Palette): void {
  const hx = c.phx + (c.hx - c.phx) * a,
    hy = c.phy + (c.hy - c.phy) * a,
    n = Math.hypot(hx, hy) || 1,
    at = placed(c.px + (c.x - c.px) * a, c.py + (c.y - c.py) * a, hx / n, hy / n),
    spec = SPEC[c.kind],
    x0 = -tail(c),
    x1 = spec.nose,
    w = spec.wid / 2,
    brake = c.acc < -0.5 || c.v < 0.2 ? BRAKE : TAIL,
    on = signals(c) && (t * BLINK_HZ + c.id * 0.37) % 1 < 0.55,
    /* 左が −1・右が 1 */
    side = on ? (c.path.move === 'L' ? -1 : 1) : 0;
  if (c.kind === 'bike') {
    addBike(m, at, x0, x1, p.sets.car[(c.color + 3) % 6], brake, side);
    return;
  }
  const bus = c.kind === 'bus',
    z = bus ? 0.75 : 0.66;
  for (const x of [0, -spec.base]) {
    wheel(m, at, x, -w - 0.03, -w + 0.16, bus ? 0.46 : 0.32);
    wheel(m, at, x, w - 0.16, w + 0.03, bus ? 0.46 : 0.32);
  }
  if (bus) addBus(m, at, x0, x1, w, p);
  else addSedan(m, at, x0, x1, w, p.sets.car[c.color], p.rgb.glass);
  for (const s of [-1, 1]) {
    const y = s * (w - 0.3);
    lamp(m, at, x0 - 0.015, y - 0.2, y + 0.2, z - 0.1, z + 0.12, brake);
    lamp(m, at, x1 + 0.015, y - 0.19, y + 0.19, z - 0.1, z + 0.08, HEAD);
  }
  if (!side) return;
  const y0 = side < 0 ? -w : w - 0.26;
  for (const x of [x0 - 0.03, x1 + 0.03]) lamp(m, at, x, y0, y0 + 0.26, z - 0.12, z + 0.16, AMBER);
  for (const x of [x1 - 0.5, x0 + 0.4]) {
    const y = side * (w + 0.02);
    m.quad(at(x, y, z - 0.08), at(x + 0.25, y, z - 0.08), at(x + 0.25, y, z + 0.12), at(x, y, z + 0.12), AMBER, true);
  }
}

export function addWalker(m: Mesh, w: Walker, a: number, road: Road, p: Palette): void {
  const q = road.walkAt(w.route, w.ps + (w.s - w.ps) * a, w.poff + (w.off - w.poff) * a),
    at = placed(q.x, q.y, q.hx, q.hy),
    swing = w.v ? Math.sin(w.gait) * 0.26 : 0,
    { legs, skin } = p.rgb,
    wear = p.sets.wear[w.color];
  m.block(at, 0, [swing - 0.08, swing + 0.1, 0.03, 0.17], 0.8, [-0.08, 0.08, 0.03, 0.17], legs);
  m.block(at, 0, [-swing - 0.08, -swing + 0.1, -0.17, -0.03], 0.8, [-0.08, 0.08, -0.17, -0.03], legs);
  m.block(at, 0.78, [-0.12, 0.12, -0.2, 0.2], 1.42, [-0.11, 0.11, -0.24, 0.24], wear);
  m.ball(at, 0, 0, 1.6, 0.15, skin, 6, 4);
  m.ball(at, -0.02, 0, 1.67, 0.15, HAIR, 6, 3, 0.85);
}

/* ---------- 信号 ---------- */

function disc(m: Mesh, at: Place, x: number, y: number, z: number, r: number, c: RGB): void {
  const N = 10,
    p = (i: number): Point => at(x, y + r * Math.cos((i / N) * TAU), z + r * Math.sin((i / N) * TAU));
  for (let i = 0; i < N; i++) m.tri(at(x, y, z), p(i), p(i + 1), c, true);
}

export function addLamps(
  m: Mesh,
  all: readonly Head[],
  walks: readonly WalkHead[],
  road: Road,
  plan: Plan,
  t: number,
): void {
  const Z = 5.4,
    X = 0.14;
  for (const { arm, at } of all) {
    const { main, arrow } = plan.head(arm % 2, t);
    for (const [k, y] of [
      ['G', 0.74],
      ['Y', 0],
      ['R', -0.74],
    ] as const)
      disc(m, at, X, y, Z, 0.31, main === k ? LAMP[k] : OFF[k]);
    if (!road.sec(arm).right) continue;
    const c = arrow ? LAMP.G : OFF.G,
      z = Z - 0.75,
      y = -0.77;
    m.quad(
      at(X, y + 0.28, z - 0.06),
      at(X, y - 0.02, z - 0.06),
      at(X, y - 0.02, z + 0.06),
      at(X, y + 0.28, z + 0.06),
      c,
      true,
    );
    m.tri(at(X, y, z - 0.22), at(X, y - 0.3, z), at(X, y, z + 0.22), c, true);
  }
  for (const { arm, at } of walks) {
    const l = plan.crossing(arm, t),
      on = l === 'G' || (l === 'F' && (t * 2) % 1 < 0.6);
    lamp(m, at, 0.24, -0.22, 0.22, 2.8, 3.2, l === 'R' ? LAMP.R : OFF.R);
    lamp(m, at, 0.24, -0.22, 0.22, 2.3, 2.7, on ? LAMP.G : OFF.G);
  }
}

/** 停止線の手前の路面に、車線ごとの信号の色を置く。上から見ても分かるようにするための目印 */
export function addStopGlow(m: Mesh, road: Road, plan: Plan, t: number): void {
  for (let arm = 0; arm < ARMS; arm++) {
    const x = road.stopX[arm % 2] - 0.75,
      { main, arrow } = plan.head(arm % 2, t);
    for (const { lane, moves } of laneMoves(road, arm)) {
      const y = road.laneY(arm, lane, 0),
        /* 右折矢印の間は、右折専用の車線だけを青にする */
        c = LAMP[arrow && moves.length === 1 && moves[0] === 'R' ? 'G' : main],
        p = (a: number, b: number): Point => {
          const q = armPoint(arm, a, b);
          return [q.x, q.y, 0.06];
        },
        h = LANE / 2 - 0.22;
      m.quad(p(x, y - h), p(x + 0.62, y - h), p(x + 0.62, y + h), p(x, y + h), c, true);
    }
  }
}
