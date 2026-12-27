/**
 * 図の中の物の位置。長さは m で、x は壁から手前へ、y は壁に沿って、z は上へ測る。
 * 広い画面では部屋を横に並べて幹線を壁の上に通し、狭い画面では 3 階建てにして幹線を縦に通す
 */
import { isoAt, type Pt, type Vec3 } from '@lib/gfx/iso';
import type { Wire } from './supply';

/** 家の中の線。E はアースの線 */
export type Net = Wire | 'E';

/** 壁の線を描く深さ [m] */
export const WALL_X = 0.02;

const WIDE = {
  narrow: false,
  W: 1120,
  H: 684,
  origin: { x: 436, y: 296 },
  /** 1 m の大きさ [px] と、左右の向き */
  scale: 52,
  dir: 1,
  roomW: 3.5,
  depth: 2.6,
  roomH: 2.55,
  lens: { r: 67, k: 2.45 },
  font: 13,
  wireW: 4,
  /** 電柱の足もとと高さ */
  pole: { x: 4.6, y: -3.5, h: 5.6, r: 0.16 },
  tank: { top: 4.62, step: 0.36, y0: 0.2, y1: 1.22 },
  ground: [-0.6, 12.1, 0],
} as const;
const NARROW = {
  narrow: true,
  W: 400,
  H: 690,
  origin: { x: 285, y: 556 },
  scale: 40,
  dir: -1,
  roomW: 2.7,
  depth: 1.7,
  roomH: 2.2,
  lens: { r: 39, k: 2.35 },
  font: 11.5,
  wireW: 3,
  pole: { x: -1.7, y: 5.35, h: 14.1, r: 0.13 },
  tank: { top: 13.55, step: 0.5, y0: -1.32, y1: -0.2 },
  ground: [3.75, 1.5, 0],
} as const;

/** 広い画面の、分電盤を置く所の幅 [m] */
const HALL_W = 2;
/** 狭い画面の、1 階ぶんの高さ [m] */
const FLOOR_H = 5;
/** コンセントのプレートの幅と高さ [m]。見やすいように実物より大きい */
export const PLATE = { w: 0.5, h: (0.5 * 108) / 66 };
/** この幅 [px] より狭ければ、3 階建ての図にする。style.css の .ov-scene の境目に左右の余白を足した幅 */
export const NARROW_PX = 670;

export function layoutOf(wires: readonly Wire[], narrow: boolean) {
  const g = narrow ? NARROW : WIDE,
    I = isoAt(g.origin.x, g.origin.y, g.scale, g.dir),
    { roomW, roomH, pole } = g,
    n = wires.length,
    order = (w: Net): number => (w === 'E' ? n : wires.indexOf(w)),
    roomY = (i: number): number => (narrow ? 0 : i * roomW),
    roomZ = (i: number): number => (narrow ? (2 - i) * FLOOR_H : 0),
    outletY = (i: number): number => roomY(i) + (narrow ? 1.66 : 0.78),
    outletZ = (i: number): number => roomZ(i) + (narrow ? 0.86 : 0.92),
    /** 広い画面の幹線の高さ */
    busZ = (w: Net): number => (w === 'E' ? 1.56 : roomH - 0.14 - order(w) * 0.2),
    /** 狭い画面の幹線の横の位置 */
    riserY = (w: Net): number => roomW + 0.16 + (w === 'E' ? 0 : n - order(w)) * (0.72 / n),
    /** 部屋へ分かれる線の、コンセントの中心からの横のずれ。slot は並びの位置 */
    slotY = (i: number, slot: number): number => outletY(i) + slot * (narrow ? -0.12 : 0.13),
    /** 部屋 i へ分かれる点 */
    tap = (i: number, w: Net, slot: number): Vec3 =>
      narrow ? [WALL_X, riserY(w), roomZ(i) + 1.98 - order(w) * 0.13] : [WALL_X, slotY(i, slot), busZ(w)],
    /** 分かれる点からコンセントまでの線 */
    branch = (i: number, w: Net, slot: number): Vec3[] => {
      const a = tap(i, w, slot),
        y = slotY(i, slot),
        end: Vec3 = [WALL_X, y, outletZ(i) + PLATE.h / 2];
      return narrow ? [a, [WALL_X, y, a[2]], end] : [a, end];
    },
    /** 建物の、部屋と反対の端 */
    endY = narrow ? roomW + 0.98 : -HALL_W,
    /** 引き込み線が建物に着く点と、分電盤を出る点 */
    entry = (w: Wire): Vec3 =>
      narrow ? [WALL_X, endY - 0.03, 13.45 - order(w) * 0.36] : [WALL_X, endY + 0.03, busZ(w)],
    board = (w: Wire): Vec3 => (narrow ? [WALL_X, riserY(w), 12.3] : [WALL_X, -0.45, busZ(w)]),
    /* 変圧器。端子は横の面に縦に並ぶ */
    terminalZ = (k: number): number => g.tank.top - 0.28 - k * g.tank.step,
    tank = {
      x: pole.x - 0.28,
      y0: pole.y + g.tank.y0,
      y1: pole.y + g.tank.y1,
      z0: terminalZ(n - 1) - 0.3,
      z1: g.tank.top,
      depth: 0.95,
    },
    terminal = (w: Wire): Vec3 => [tank.x + 0.5, narrow ? tank.y0 : tank.y1, terminalZ(order(w))],
    /** 変圧器の接地の棒・家の接地の棒の位置 */
    sourceRod: Vec3 = narrow ? [pole.x + 0.34, pole.y - 0.24, 0] : [pole.x + 0.42, pole.y + 0.18, 0],
    houseRod: Vec3 = narrow ? [0.3, riserY('E'), 0] : [g.depth + 0.5, -0.18, 0],
    /** アースの線が分電盤を出る点 */
    earthBar: Vec3 = narrow ? [WALL_X, riserY('E'), roomZ(0) + 1.98 - order('E') * 0.13] : [WALL_X, -0.18, busZ('E')],
    /** 家電を置く床の中心 */
    applianceAt = (i: number): Vec3 => (narrow ? [0.98, 0.98, roomZ(i)] : [1.35, roomY(i) + 1.98, 0]);
  return {
    ...g,
    I,
    wires,
    wallTop: narrow ? 13.7 : roomH,
    endY,
    roomY,
    roomZ,
    outletY,
    outletZ,
    busZ,
    riserY,
    tap,
    branch,
    entry,
    board,
    tank,
    terminal,
    sourceRod,
    houseRod,
    earthBar,
    applianceAt,
    /** エアコンの中心 y */
    airconY: narrow ? 0.68 : roomY(2) + 2.1,
  };
}
export type Layout = ReturnType<typeof layoutOf>;

/** 2 点の間で、a から d [px] だけ b へ寄った点 */
export function toward(a: Pt, b: Pt, d: number): Pt {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [a[0] + ((b[0] - a[0]) / len) * d, a[1] + ((b[1] - a[1]) / len) * d];
}
