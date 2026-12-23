/** 車と歩行者の立体。前輪の所が原点で、前が x・右が y */
import { type Palette, type RGB, rgb, tone } from '@lib/street/colors';
import { type Mesh, type Place, type Point, placed } from '@lib/street/mesh';
import { type Car, SPEC, signals, tail, type Walker } from './driving';
import { type Road, TAU } from './road';

const TYRE = rgb('#1a1f21');
const HUB = rgb('#8c9499');
const DARK = rgb('#1b1f22');
const BRAKE = rgb('#ff3322');
const TAIL = rgb('#8e2018');
const HEAD = rgb('#fff6d8');
const AMBER = rgb('#ffa51f');
const HELMET = rgb('#e9ebe7');
const HAIR = rgb('#3a2f28');

/** 方向指示器の点滅。1 秒あたりの回数と、点いている割合 */
const BLINK_HZ = 1.5;
const BLINK_ON = 0.55;

/** 前の手からの間 a（0〜1）を補った、車の位置と向き */
export function poseOf(c: Car, a: number): { x: number; y: number; hx: number; hy: number } {
  const hx = c.phx + (c.hx - c.phx) * a,
    hy = c.phy + (c.hy - c.phy) * a,
    n = Math.hypot(hx, hy) || 1;
  return { x: c.px + (c.x - c.px) * a, y: c.py + (c.y - c.py) * a, hx: hx / n, hy: hy / n };
}

/** 車輪。y0 から y1 の厚みで、半径 r */
function wheel(m: Mesh, at: Place, x: number, y0: number, y1: number, r: number): void {
  const N = 10,
    p = (i: number, y: number, k = 1): Point => {
      const a = (i / N) * TAU;
      return at(x + r * k * Math.cos(a), y, r + r * k * Math.sin(a));
    };
  for (let i = 0; i < N; i++) {
    m.quad(p(i, y0), p(i + 1, y0), p(i + 1, y1), p(i, y1), TYRE);
    for (const [y, out] of [
      [y0, y0 - 0.01],
      [y1, y1 + 0.01],
    ]) {
      m.tri(at(x, y, r), p(i, y), p(i + 1, y), TYRE);
      m.tri(at(x, out, r), p(i, out, 0.5), p(i + 1, out, 0.5), HUB);
    }
  }
}

/** 車の前後の面に付ける、光る長方形 */
function lamp(m: Mesh, at: Place, x: number, y0: number, y1: number, z0: number, z1: number, c: RGB): void {
  m.quad(at(x, y0, z0), at(x, y1, z0), at(x, y1, z1), at(x, y0, z1), c, true);
}

function addBike(m: Mesh, at: Place, x0: number, x1: number, body: RGB, brake: RGB, blink: boolean): void {
  wheel(m, at, x0 + 0.3, -0.06, 0.06, 0.3);
  wheel(m, at, x1 - 0.3, -0.06, 0.06, 0.3);
  m.box(at, [x0 + 0.35, x1 - 0.45, -0.13, 0.13], 0.42, 0.78, body);
  m.block(at, 0.5, [x1 - 0.5, x1 - 0.28, -0.05, 0.05], 1.12, [x1 - 0.72, x1 - 0.6, -0.05, 0.05], DARK);
  m.box(at, [x1 - 0.72, x1 - 0.62, -0.36, 0.36], 1.06, 1.13, DARK);
  /* 乗っている人: 胴・頭・両腕 */
  m.block(at, 0.85, [-1.05, -0.55, -0.2, 0.2], 1.45, [-0.85, -0.4, -0.24, 0.24], body);
  m.ball(at, -0.55, 0, 1.68, 0.19, HELMET);
  m.box(at, [-0.6, 0.05, -0.32, -0.2], 1.05, 1.17, body);
  m.box(at, [-0.6, 0.05, 0.2, 0.32], 1.05, 1.17, body);
  lamp(m, at, x0 - 0.01, -0.08, 0.08, 0.6, 0.74, brake);
  if (blink) lamp(m, at, x0 - 0.02, -0.26, -0.12, 0.6, 0.74, AMBER);
}

function addBus(m: Mesh, at: Place, x0: number, x1: number, w: number, p: Palette): void {
  const { bus, glass } = p.rgb,
    band = p.rgb['bus-2'];
  m.box(at, [x0, x1, -w, w], 0.35, 1.25, bus);
  m.box(at, [x0, x1, -w, w], 1.25, 1.4, band);
  m.box(at, [x0 + 0.05, x1 - 0.02, -w + 0.03, w - 0.03], 1.4, 2.45, glass);
  m.box(at, [x0, x1, -w, w], 2.45, 2.95, tone(bus, 1.12), bus);
  m.box(at, [x0 + 1.5, x0 + 4.2, -0.8, 0.8], 2.95, 3.2, band);
  for (let i = 1; i < 6; i++)
    for (const s of [-1, 1]) {
      const x = x0 + i * 1.7,
        [y0, y1] = s > 0 ? [w - 0.03, w + 0.03] : [-w - 0.03, -w + 0.03];
      m.box(at, [x - 0.06, x + 0.06, y0, y1], 1.4, 2.45, bus);
    }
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

export function addCar(m: Mesh, c: Car, a: number, t: number, road: Road, p: Palette): void {
  const q = poseOf(c, a),
    at = placed(q.x, q.y, q.hx, q.hy),
    spec = SPEC[c.kind],
    x0 = -tail(c),
    x1 = spec.nose,
    w = spec.wid / 2,
    brake = c.acc < -0.5 || c.v < 0.2 ? BRAKE : TAIL,
    /* 故障した車は、両側を点滅させる */
    blink = (c.dead || signals(road, c)) && (t * BLINK_HZ + c.id * 0.37) % 1 < BLINK_ON;
  if (c.kind === 'bike') {
    addBike(m, at, x0, x1, p.sets.car[(c.color + 3) % 6], brake, blink);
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
  if (!blink) return;
  for (const x of [x0 - 0.03, x1 + 0.03]) {
    lamp(m, at, x, -w, -w + 0.26, z - 0.12, z + 0.16, AMBER);
    if (c.dead) lamp(m, at, x, w - 0.26, w, z - 0.12, z + 0.16, AMBER);
  }
  for (const x of [x1 - 0.5, x0 + 0.4]) {
    const y = -w - 0.02;
    m.quad(at(x, y, z - 0.08), at(x + 0.25, y, z - 0.08), at(x + 0.25, y, z + 0.12), at(x, y, z + 0.12), AMBER, true);
  }
}

export function addWalker(m: Mesh, w: Walker, a: number, road: Road, p: Palette): void {
  const q = road.walk(w, w.py + (w.y - w.py) * a),
    at = placed(q.x, q.y, Math.cos(q.turn), Math.sin(q.turn)),
    swing = w.v ? Math.sin(w.gait) * 0.26 : 0,
    { legs, skin } = p.rgb,
    wear = p.sets.wear[w.color];
  m.block(at, 0, [swing - 0.08, swing + 0.1, 0.03, 0.17], 0.8, [-0.08, 0.08, 0.03, 0.17], legs);
  m.block(at, 0, [-swing - 0.08, -swing + 0.1, -0.17, -0.03], 0.8, [-0.08, 0.08, -0.17, -0.03], legs);
  m.block(at, 0.78, [-0.12, 0.12, -0.2, 0.2], 1.42, [-0.11, 0.11, -0.24, 0.24], wear);
  m.ball(at, 0, 0, 1.6, 0.15, skin);
  m.ball(at, -0.02, 0, 1.66, 0.15, HAIR, 7, 5, 0.85);
}
