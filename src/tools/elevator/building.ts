/** ビルの形。x は右、y は奥、z は上 [m]。待つ場所は昇降路の左、降りた人は右へ出る */
import type { RGB } from '@lib/street/colors';
import { HERE, Mesh, placed } from '@lib/street/mesh';
import { mix, type Palette } from './colors';
import type { Car, Lift } from './lift';

/** 図の上での階の高さと、昇降路 1 つの幅・奥行き */
export const H = 3.5;
export const W = 3.1;
const D = 2.7;
/** 廊下の手前と、部屋の奥 */
export const FRONT = -3.2;
const BACK = 3;
/** 床の厚さと、箱の高さ */
const SLAB = 0.28;
const TALL = 2.75;
/** 窓の並ぶ間隔の目安 */
const BAY = 3.4;

export interface Size {
  /** 待つ場所と、出ていく側の幅 */
  wait: number;
  exit: number;
}
export const WIDE: Size = { wait: 21, exit: 11 };
export const NARROW: Size = { wait: 12, exit: 5 };

/** 昇降路 i の左の端 */
export const shaftX = (i: number): number => i * W;

/** 動かない面 */
export function building(floors: number, cars: number, { wait, exit }: Size, { c }: Palette): Mesh {
  const m = new Mesh(),
    right = cars * W,
    n = floors + 1,
    top = n * H,
    floor = mix(c.slab, c.wall, 0.45);
  m.box(HERE, [-wait - 60, right + exit + 60, FRONT - 60, 60], -0.8, -SLAB, c.ground);
  for (let f = 0; f < n; f++) {
    const z = f * H;
    /* 床。昇降路の所は手前の廊下だけ */
    for (const r of [
      [-wait, 0, FRONT, BACK],
      [right, right + exit, FRONT, BACK],
      [0, right, FRONT, -0.05],
    ] as const)
      m.box(HERE, r, z - SLAB, z, floor, c.slab);
    /* 奥の壁と窓。1 階は窓のかわりに壁の色を変える */
    for (const [x0, x1] of [
      [-wait, 0],
      [right, right + exit],
    ]) {
      const wall = (a: number, b: number, y: number, z0: number, z1: number, col: RGB): void =>
        m.quad([a, y, z0], [b, y, z0], [b, y, z1], [a, y, z1], col, true);
      wall(x0, x1, BACK, z, z + H - SLAB, f ? c.wall : mix(c.wall, c.car, 0.35));
      if (!f) continue;
      const k = Math.max(1, Math.round((x1 - x0) / BAY)),
        step = (x1 - x0) / k;
      for (let i = 0; i < k; i++)
        wall(x0 + i * step + 0.45, x0 + (i + 1) * step - 0.45, BACK - 0.02, z + 1.15, z + 2.5, c.window);
    }
  }
  m.box(
    HERE,
    [-wait - 0.3, right + exit + 0.3, FRONT, BACK + 0.3],
    top - SLAB,
    top + 0.12,
    mix(c.slab, c.wall, 0.3),
    c.slab,
  );
  /* 昇降路。奥の壁、両端の壁、間の柱、階の境の梁 */
  m.quad([0, D, -SLAB], [right, D, -SLAB], [right, D, top], [0, D, top], c.shaft, true);
  for (const x of [0, right]) m.box(HERE, [x - 0.12, x + 0.12, 0, BACK], -SLAB, top, c.frame);
  for (let i = 1; i < cars; i++)
    m.box(HERE, [shaftX(i) - 0.07, shaftX(i) + 0.07, 0, D], -SLAB, top, mix(c.frame, c.shaft, 0.35));
  for (let f = 1; f < n; f++) m.box(HERE, [0, right, -0.12, 0.02], f * H - 0.45, f * H, c.frame);
  /* 屋上の機械室 */
  m.box(
    HERE,
    [-0.5, right + 0.5, -0.4, BACK],
    top + 0.12,
    top + 2.1,
    mix(c.slab, c.frame, 0.4),
    mix(c.slab, c.frame, 0.25),
  );
  return m;
}

/** 箱の底の高さ [階]。over は次の手までの端数 [s] */
export const carAt = (car: Car, over: number): number => car.pos + car.v * over;

/** 箱と吊るロープ。扉はガラスにして、開くと両側へ寄せる */
export function addCar(m: Mesh, glass: Mesh, car: Car, over: number, floors: number, { c }: Palette): void {
  const x0 = shaftX(car.id) + 0.2,
    x1 = x0 + W - 0.4,
    mid = (x0 + x1) / 2,
    z = carAt(car, over) * H,
    zt = z + TALL,
    y0 = 0.08,
    y1 = D - 0.25,
    side = mix(c.car, c.frame, 0.3),
    open = car.door * ((x1 - x0) / 2 - 0.22);
  m.box(HERE, [x0, x1, y0, y1], z - 0.2, z, c.frame);
  m.box(HERE, [x0, x1, y0, y1], zt, zt + 0.18, c.frame);
  m.quad([x0, y1, z], [x1, y1, z], [x1, y1, zt], [x0, y1, zt], c.car, true);
  for (const x of [x0, x1]) m.quad([x, y0, z], [x, y1, z], [x, y1, zt], [x, y0, zt], side, true);
  const zf = z + 0.01;
  m.quad([x0, y0, zf], [x1, y0, zf], [x1, y1, zf], [x0, y1, zf], mix(c.car, c.frame, 0.45), true);
  m.box(HERE, [mid - 0.05, mid + 0.05, 1.2, 1.3], zt, (floors + 1) * H, c.frame);
  for (const [a, b] of [
    [x0, mid - open],
    [mid + open, x1],
  ])
    glass.quad([a, 0.02, z], [b, 0.02, z], [b, 0.02, zt], [a, 0.02, zt], c.glass, true);
  for (const x of [mid - open, mid + open]) m.box(HERE, [x - 0.06, x + 0.06, -0.02, 0.05], z, zt, c.frame);
}

/** 呼び出しに応えて来る箱の、行く向きを示すランプ */
export function addLamps(m: Mesh, l: Lift, { c }: Palette): void {
  const s = 0.5,
    y = -0.3;
  for (const q of l.calls) {
    if (q.car < 0) continue;
    const up = q.dir > 0,
      x = shaftX(q.car) + W / 2 + (up ? -0.6 : 0.6),
      z = q.floor * H + 2.15,
      [base, tip] = up ? [z, z + 0.8] : [z + 0.8, z];
    m.tri([x - s, y, base], [x + s, y, base], [x, y, tip], c.lamp, true);
  }
}

/** 人。自分の頭の上には目印を出す */
export function addPerson(m: Mesh, x: number, y: number, z: number, wear: RGB, you: boolean, { c }: Palette): void {
  const at = placed(x, y, 1, 0);
  m.post(at, 0, 0, 0.36, z + 0.02, z + 1.2, wear, 7, 0.24);
  m.ball(at, 0, 0, z + 1.5, 0.27, c.skin);
  if (you) m.tri([x - 0.42, y, z + 2.85], [x + 0.42, y, z + 2.85], [x, y, z + 2.1], c.lamp, true);
}
