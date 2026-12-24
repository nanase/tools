/** 機械の立体の形と部品の並べ方。x は筒の軸、y は上、z は手前。1 が約 4 cm */

import type { Machine } from './machine';
import type { Mat, Part } from './metal-gl';
import { alongX, dirOf, move, type P3, Solid, spinX } from './solid';
import { TONES, WIDTH } from './spec';

const TAU = Math.PI * 2;
const rad = (d: number): number => (d * Math.PI) / 180;
/** 軸の高さと、外の筒・回る筒の半径 */
export const Y = 13,
  RO = 9,
  RI = 8.2,
  ROT = 8,
  ROTI = 7.2;
/** 外の筒を切り取って中を見せる角度（手前の上） */
const CUT: [number, number] = [rad(92), rad(158)];
/** 穴の並びの幅と、筒の中での位置 */
const RING = 3;
export const RINGX = [2.4, 7.6] as const;
export const WIDE = 10;

const at = (r: number, t: number, x: number): P3 => [x, r * Math.sin(t), -r * Math.cos(t)];
/** 筒の一部。r0〜r1 の厚みで、角度 t0〜t1 */
export function arc(s: Solid, x0: number, x1: number, r0: number, r1: number, t0: number, t1: number): void {
  if (t1 - t0 < 1e-4) return;
  const n = Math.max(1, Math.ceil((t1 - t0) / rad(5))),
    N = (t: number, k: number): P3 => [0, k * Math.sin(t), -k * Math.cos(t)];
  for (let i = 0; i < n; i++) {
    const a = t0 + ((t1 - t0) * i) / n,
      b = t0 + ((t1 - t0) * (i + 1)) / n;
    const face = (r: number, k: number): void => {
      s.tri(at(r, a, x0), at(r, a, x1), at(r, b, x1), N(a, k), N(a, k), N(b, k));
      s.tri(at(r, a, x0), at(r, b, x1), at(r, b, x0), N(a, k), N(b, k), N(b, k));
    };
    face(r1, 1);
    face(r0, -1);
    for (const [x, k] of [
      [x0, -1],
      [x1, 1],
    ]) {
      const nn: P3 = [k, 0, 0];
      s.tri(at(r0, a, x), at(r1, a, x), at(r1, b, x), nn, nn, nn);
      s.tri(at(r0, a, x), at(r1, b, x), at(r0, b, x), nn, nn, nn);
    }
  }
  for (const [t, k] of [
    [t0, -1],
    [t1, 1],
  ]) {
    const nn: P3 = [0, k * Math.cos(t), k * Math.sin(t)];
    s.tri(at(r0, t, x0), at(r1, t, x0), at(r1, t, x1), nn, nn, nn);
    s.tri(at(r0, t, x0), at(r1, t, x1), at(r0, t, x1), nn, nn, nn);
  }
}
/** 切り取る角度を除いて筒の一部を置く */
function arcCut(s: Solid, x0: number, x1: number, r0: number, r1: number, t0: number, t1: number, cut: boolean): void {
  if (!cut) {
    arc(s, x0, x1, r0, r1, t0, t1);
    return;
  }
  for (const o of [-TAU, 0, TAU]) {
    const c0 = CUT[0] + o,
      c1 = CUT[1] + o;
    if (c1 <= t0 || c0 >= t1) continue;
    if (c0 > t0) arcCut(s, x0, x1, r0, r1, t0, c0, true);
    if (c1 < t1) arcCut(s, x0, x1, r0, r1, c1, t1, true);
    return;
  }
  arc(s, x0, x1, r0, r1, t0, t1);
}
/** 穴のあいた輪。穴の真ん中が角度 0 から n 等分の所に来る */
function holed(s: Solid, x: number, r0: number, r1: number, n: number, cut: boolean): void {
  for (let k = 0; k < n; k++)
    arcCut(s, x - RING / 2, x + RING / 2, r0, r1, ((k + WIDTH / 2) / n) * TAU, ((k + 1 - WIDTH / 2) / n) * TAU, cut);
}
/** 穴のない所 */
function plain(s: Solid, xs: readonly (readonly [number, number])[], r0: number, r1: number, cut: boolean): void {
  for (const [a, b] of xs) arcCut(s, a, b, r0, r1, 0, TAU, cut);
}
const GAPS = [
  [0.3, RINGX[0] - RING / 2],
  [RINGX[0] + RING / 2, RINGX[1] - RING / 2],
  [RINGX[1] + RING / 2, WIDE - 0.3],
] as const;
export function stator(n0: number, n1: number): Solid {
  const s = new Solid();
  plain(s, GAPS, RI, RO, true);
  holed(s, RINGX[0], RI, RO, n0, true);
  holed(s, RINGX[1], RI, RO, n1, true);
  /* 両端の縁と、空気を吸い込む丸い口 */
  for (const [a, b] of [
    [-0.4, 0.3],
    [WIDE - 0.3, WIDE + 0.4],
  ]) {
    arc(s, a, b, RI, RO + 0.6, 0, TAU);
    arcCut(s, a, b, 5.2, RI, 0, TAU, true);
  }
  return s;
}
/** 回る筒。外から圧縮空気を送る霧笛には羽根がなく、端を板でふさぐ */
export function rotor(n0: number, n1: number, fan = true): Solid {
  const s = new Solid();
  plain(s, GAPS, ROTI, ROT, false);
  holed(s, RINGX[0], ROTI, ROT, n0, false);
  holed(s, RINGX[1], ROTI, ROT, n1, false);
  if (!fan) {
    arc(s, 0.5, 1.3, 0.05, ROTI, 0, TAU);
    return s;
  }
  /* 羽根と軸 */
  for (let k = 0; k < 8; k++) {
    const t = ((k + 0.5) / 8) * TAU;
    arc(s, 0.4, WIDE - 0.4, 1.6, ROTI, t - 0.018, t + 0.018);
  }
  s.lathe(
    [
      [0.2, 0],
      [0.2, 2.1],
      [WIDE - 0.2, 2.1],
      [WIDE - 0.2, 0],
    ],
    24,
    alongX(),
    dirOf(alongX()),
  );
  return s;
}
/** ふた。手前の下と、奥の 2 枚が筒から離れる */
export const LID: readonly [number, number, number][] = [
  [rad(161), rad(262), rad(208)],
  [rad(-92), rad(89), rad(10)],
];
export function lid(j: number): Solid {
  const s = new Solid();
  arc(s, -RING / 2 - 0.25, RING / 2 + 0.25, RO + 0.08, RO + 0.55, LID[j][0], LID[j][1]);
  return s;
}
const paint = (r: number, g: number, b: number, rough = 0.42, metal = 0.25): Mat => ({ c: [r, g, b], metal, rough });
export const M = {
  body: paint(0.2, 0.31, 0.33),
  bright: { c: [0.8, 0.36, 0.06], metal: 0.25, rough: 0.6 } as Mat,
  steel: { c: [0.62, 0.64, 0.66], metal: 1, rough: 0.34 } as Mat,
  lid: paint(0.27, 0.02, 0.012, 0.5, 0),
  lit: { ...paint(0.7, 0.08, 0.02, 0.45, 0), glow: 0.25 } as Mat,
  motor: paint(0.28, 0.33, 0.3, 0.5, 0.1),
  dark: paint(0.07, 0.08, 0.09, 0.55, 0.3),
  floor: { c: [0.3, 0.31, 0.32], metal: 0, rough: 0.95, kind: 1 } as Mat,
  horn: paint(0.3, 0.025, 0.015, 0.42, 0),
};
/** 筒ごとの左端の位置と、受け持つ 2 音 */
export const DRUMS: readonly { x: number; t: readonly [number, number] }[] = [
  { x: -49.5, t: [0, 2] },
  { x: -37.5, t: [3, 4] },
  { x: -12, t: [6, 8] },
  { x: 0, t: [9, 10] },
  { x: 14, t: [1, 5] },
  { x: 39.5, t: [7, 11] },
];
export const MOTORS = [
  [-26, -13.5],
  [25.5, 38],
] as const;
export function motor(a: number, b: number): Solid {
  const s = new Solid(),
    c = alongX(),
    d = dirOf(c);
  s.lathe(
    [
      [a, 0],
      [a, 4.6],
      [a + 0.8, 5.8],
      [b - 0.8, 5.8],
      [b, 4.6],
      [b, 0],
    ],
    40,
    c,
    d,
  );
  for (let k = 0; k < 20; k++) arc(s, a + 1.4, b - 1.4, 5.7, 6.5, (k / 20) * TAU - 0.04, (k / 20) * TAU + 0.04);
  s.box((a + b) / 2 - 2.4, (a + b) / 2 + 2.4, 5, 8.4, -2.2, 2.2);
  s.box(a + 1.5, b - 1.5, -Y + 3, -4.5, -4.2, 4.2);
  return s;
}
export function shaft(a: number, b: number): Solid {
  const c = alongX();
  return new Solid().lathe(
    [
      [a, 0],
      [a, 0.9],
      [b, 0.9],
      [b, 0],
    ],
    20,
    c,
    dirOf(c),
  );
}
/** 台と、筒を受ける脚 */
export function base(x0: number, x1: number, legs: readonly number[]): Solid {
  const s = new Solid();
  s.box(x0, x1, 0.2, 1.6, 5.4, 7.4).box(x0, x1, 0.2, 1.6, -7.4, -5.4);
  for (let x = x0 + 2; x < x1; x += 11.6) s.box(x, x + 1.4, 0.4, 1.4, -5.4, 5.4);
  for (const x of legs) s.box(x - 0.5, x + 0.5, 1.6, 6.2, -6.4, 6.4);
  return s;
}
export function floor(): Solid {
  return new Solid().quad([-260, 0, 200], [260, 0, 200], [260, 0, -260], [-260, 0, -260]);
}
/** ラッパ。音は開いた口から出る */
export function horn(x0: number, x1: number, r0: number, r1: number): Solid {
  const p: [number, number][] = [],
    n = 26;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    p.push([x0 + (x1 - x0) * u, r0 * (r1 / r0) ** (u ** 1.15)]);
  }
  const back = p.map(([x, r]): [number, number] => [x, r - 0.35]).reverse(),
    c = alongX();
  return new Solid().lathe([...p, ...back], 56, c, dirOf(c));
}
/** 往復するピストン。奥の端は板でふさがっている */
export function plunger(): Solid {
  const s = slotted(-26.4, 4, 3.2, 1.1, 7.2, 8, false);
  arc(s, -26.4, -25.6, 0.05, 7.3, 0, TAU);
  return s;
}
/** 周に沿った溝のある筒（ダイアフォン）。溝の数 n、溝の間隔 gap、溝の幅 wide */
export function slotted(x0: number, n: number, gap: number, wide: number, r0: number, r1: number, cut: boolean): Solid {
  const s = new Solid();
  let x = x0;
  for (let k = 0; k <= n; k++) {
    const w = k === 0 || k === n ? gap * 1.6 : gap - wide;
    arcCut(s, x, x + w, r0, r1, 0, TAU, cut);
    x += w;
    if (k < n) {
      /* 溝の間をつなぐ細い柱 */
      for (let j = 0; j < 6; j++) arcCut(s, x, x + wide, r0, r1, (j / 6) * TAU - 0.05, (j / 6) * TAU + 0.05, cut);
      x += wide;
    }
  }
  return s;
}
/** 立体の部品を並べる。turn は軸 0・1 の図での角度 */
export function partsOf(c: Machine, turn: readonly number[], sway: number, crank: number): Part[] {
  const o: Part[] = [{ mesh: 'floor', mat: M.floor, at: move(0, 0, 0) }];
  if (c.kind === 'music') {
    o.push({ mesh: 'base', mat: M.dark, at: move(0, 0, 0) });
    MOTORS.forEach((_, i) => {
      o.push({ mesh: `motor${i}`, mat: M.motor, at: move(0, Y, 0) });
    });
    o.push({ mesh: 'shaft0', mat: M.steel, at: move(0, Y, 0) }, { mesh: 'shaft1', mat: M.steel, at: move(0, Y, 0) });
    DRUMS.forEach((d, i) => {
      o.push({ mesh: `rotor${i}`, mat: M.bright, at: spinX(turn[TONES[d.t[0]].g], d.x, Y, 0) });
      o.push({ mesh: `stator${i}`, mat: M.body, at: move(d.x, Y, 0) });
      d.t.forEach((t, j) => {
        for (const k of [0, 1]) {
          const a = LID[k][2],
            r = c.open[t] * 2.3;
          o.push({
            mesh: `lid${k}`,
            mat: c.open[t] > 0.4 ? M.lit : M.lid,
            at: move(d.x + RINGX[j], Y + r * Math.sin(a), -r * Math.cos(a)),
          });
        }
      });
    });
    return o;
  }
  o.push({ mesh: 'base', mat: M.dark, at: move(0, 0, 0) });
  if (c.kind === 'piston') {
    o.push({ mesh: 'piston', mat: M.bright, at: move(sway, Y, 0) }, { mesh: 'case', mat: M.body, at: move(0, Y, 0) });
  } else {
    o.push(
      { mesh: 'rotor0', mat: M.bright, at: spinX(turn[0], c.kind === 'hand' ? -14 : -24, Y, 0) },
      { mesh: 'case', mat: M.body, at: move(c.kind === 'hand' ? -14 : -24, Y, 0) },
    );
  }
  if (c.fog)
    o.push({ mesh: 'horn', mat: M.horn, at: move(0, Y, 0) }, { mesh: 'pipe', mat: M.steel, at: move(0, 0, 0) });
  else
    o.push(
      { mesh: 'gear', mat: M.motor, at: move(0, Y, 0) },
      { mesh: 'crank', mat: M.steel, at: spinX(-crank, 13, Y, 0) },
      { mesh: 'grip', mat: M.lid, at: move(13, Y - 9 * Math.sin(-crank) * -1, 9 * Math.cos(crank)) },
    );
  return o;
}
