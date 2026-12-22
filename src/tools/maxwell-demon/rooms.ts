/**
 * 部屋の形: 仕切り・扉・通路の置き場所。箱は幅 2・高さ 1 で、部屋は 2 つ（0 と 1）。
 * 左右の 2 部屋なら 0 が左で 1 が右、真ん中の部屋なら 0 が外で 1 が中。
 * 扉は仕切りの厚みの真ん中にあり、仕切りを厚くした分が扉の前後の通路になる
 */
import { clamp } from '@lib/num/clamp';

export type Layout = 'half' | 'core';
export type Side = 0 | 1;

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface Door {
  /** 扉の中心 */
  x: number;
  y: number;
  /** 部屋 0 から 1 への向き */
  nx: number;
  ny: number;
  /** 扉の幅の半分 */
  hw: number;
  /** 扉の端（下か右）から次の扉か壁までの長さ。悪魔を描く場所 */
  tail: number;
}
export interface RoomSpec {
  layout: Layout;
  /** 扉の数（1〜4） */
  doors: number;
  /** 扉 1 枚の幅（箱の高さとの比） */
  gap: number;
  /** 通路の長さ（箱の高さとの比）。0 なら通路なし */
  len: number;
}
export interface Rooms extends RoomSpec {
  list: Door[];
  /** 厚みのある仕切り。左右の 2 部屋で通路がなければ空で、仕切りは厚み 0 の線 */
  solids: Rect[];
  /** 仕切りの厚みの半分 */
  half: number;
  /** 全体に占める部屋ごとの広さ */
  vol: [number, number];
  /** 真ん中の部屋の内側 */
  inner: Rect | null;
}

export const DOORS_MAX = 4;
/** 真ん中の部屋の内側の幅と高さの半分 */
const CX = 0.45;
const CY = 0.23;
/** 真ん中の部屋の壁の厚み（通路なし） */
const THIN = 0.016;

/** 扉 1 枚の幅の上限。扉どうしの間に悪魔の立つ壁を残す */
export const gapMax = (layout: Layout, doors: number): number =>
  layout === 'core' ? 0.27 : doors === 1 ? 0.6 : Math.floor(50 / doors) / 100;
/** 通路の長さの上限。真ん中の部屋では、外側に分子の通れる広さを残す */
export const lenMax = (layout: Layout): number => (layout === 'core' ? 0.2 : 0.4);

/** 線分 [a, b] から扉の幅を抜いた残り */
function cut(a: number, b: number, gaps: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let p = a;
  for (const [g0, g1] of gaps) {
    out.push([p, g0]);
    p = g1;
  }
  out.push([p, b]);
  return out;
}

export function buildRooms(spec: RoomSpec): Rooms {
  const { layout } = spec,
    doors = clamp(Math.round(spec.doors), 1, DOORS_MAX),
    /* 左右の 2 部屋で扉が 1 枚なら、入力の上限より広くてもそのまま置ける */
    gap = layout === 'half' && doors === 1 ? spec.gap : Math.min(spec.gap, gapMax(layout, doors)),
    len = Math.min(spec.len, lenMax(layout)),
    hw = gap / 2,
    base = { layout, doors, gap, len };
  if (layout === 'half') {
    const free = 1 - doors * gap,
      /* 扉が 1 枚なら真ん中。2 枚以上なら、どの扉の下にも悪魔の立つ壁を同じだけ残す */
      tail = doors === 1 ? free / 2 : free / (doors + 0.5),
      above = free - doors * tail,
      half = len / 2,
      list: Door[] = Array.from({ length: doors }, (_, j) => ({
        x: 1,
        y: above + j * (gap + tail) + hw,
        nx: 1,
        ny: 0,
        hw,
        tail,
      }));
    const solids: Rect[] = half
      ? cut(
          0,
          1,
          list.map((d) => [d.y - hw, d.y + hw]),
        ).map(([y0, y1]) => ({ x0: 1 - half, x1: 1 + half, y0, y1 }))
      : [];
    return { ...base, list, solids, half, vol: [0.5, 0.5], inner: null };
  }
  const t = len || THIN,
    half = t / 2,
    inner: Rect = { x0: 1 - CX, x1: 1 + CX, y0: 0.5 - CY, y1: 0.5 + CY },
    list = (
      [
        { x: inner.x0 - half, y: 0.5, nx: 1, ny: 0, hw, tail: CY - hw },
        { x: inner.x1 + half, y: 0.5, nx: -1, ny: 0, hw, tail: CY - hw },
        { x: 1, y: inner.y0 - half, nx: 0, ny: 1, hw, tail: CX - hw },
        { x: 1, y: inner.y1 + half, nx: 0, ny: -1, hw, tail: CX - hw },
      ] satisfies Door[]
    ).slice(0, doors),
    solids: Rect[] = [];
  const walls: [number, Rect][] = [
    [0, { x0: inner.x0 - t, x1: inner.x0, y0: inner.y0 - t, y1: inner.y1 + t }],
    [1, { x0: inner.x1, x1: inner.x1 + t, y0: inner.y0 - t, y1: inner.y1 + t }],
    [2, { x0: inner.x0, x1: inner.x1, y0: inner.y0 - t, y1: inner.y0 }],
    [3, { x0: inner.x0, x1: inner.x1, y0: inner.y1, y1: inner.y1 + t }],
  ];
  for (const [k, w] of walls) {
    const has = k < doors;
    if (k < 2) for (const [y0, y1] of cut(w.y0, w.y1, has ? [[0.5 - hw, 0.5 + hw]] : [])) solids.push({ ...w, y0, y1 });
    else for (const [x0, x1] of cut(w.x0, w.x1, has ? [[1 - hw, 1 + hw]] : [])) solids.push({ ...w, x0, x1 });
  }
  /* 通路は、扉から部屋の側の半分をその部屋の広さに数える */
  const ch = doors * gap * half,
    in1 = 4 * CX * CY + ch,
    out0 = 2 - 4 * (CX + t) * (CY + t) + ch,
    all = in1 + out0;
  return { ...base, list, solids, half, vol: [out0 / all, in1 / all], inner };
}

/** 半径 r の分子を置ける所か（通路の中には置かない） */
export function inRoom(R: Rooms, s: Side, x: number, y: number, r: number): boolean {
  if (x < r || x > 2 - r || y < r || y > 1 - r) return false;
  if (!R.inner) return s === 0 ? x < 1 - R.half - r : x > 1 + R.half + r;
  const { x0, x1, y0, y1 } = R.inner,
    m = s === 1 ? -r : 2 * R.half + r,
    within = x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m;
  return s === 1 ? within : !within;
}
