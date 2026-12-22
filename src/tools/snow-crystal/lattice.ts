/**
 * 枝 1 本が受け持つ 60 度の範囲の、六角の格子。中心から近い順に並べ、番号で扱う。
 * 点は軸の座標 (q, r) で表し、枝の向きが q の軸になる。番号の並びは枝の向きに対して上半分と下半分に分かれる
 */
import { mod } from '@lib/num/mod';

/** 隣の 6 点の向き */
const NEIGHBORS = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
] as const;

export const ROOT3_2 = Math.sqrt(3) / 2;

export class Lattice {
  /** 点の数 */
  readonly size: number;
  /** 計算する範囲の半径（格子の間隔が単位） */
  readonly reach: number;
  /** 枝の向きに測った距離と、枝の軸からの隔たり */
  readonly along: Int16Array;
  readonly aside: Int16Array;
  /** 中心からの距離 */
  readonly dist: Float32Array;
  /** 結晶全体で同じ点がいくつあるか（1・3・6） */
  readonly weight: Uint8Array;
  /** 隣の 6 点の番号。範囲の外は自分の番号 */
  readonly near: Int32Array;
  /** 隣り合わない点どうしの 3 組。同じ組の点は順番に依らず更新できる */
  readonly colors: readonly Int32Array[];
  /** 隣の枝との境（+30 度・−30 度）にある点の番号。範囲の外は −1 */
  readonly borders: readonly (readonly number[])[];
  private readonly lower: Uint8Array;
  private readonly ids = new Map<number, number>();

  constructor(radius: number) {
    this.reach = Math.ceil(radius * 1.42 + 12);
    const X = this.reach,
      list: [dist: number, a: number, b: number, side: number][] = [];
    for (let a = 0; a <= X * 1.2; a++)
      for (let b = 0; b <= a; b++) {
        const d = Math.sqrt(a * a + a * b + b * b);
        if (d > X + 1) continue;
        list.push([d, a, b, 0]);
        if (b > 0) list.push([d, a, b, 1]);
      }
    list.sort((p, q) => p[0] - q[0]);
    const n = list.length;
    this.size = n;
    this.along = new Int16Array(n);
    this.aside = new Int16Array(n);
    this.lower = new Uint8Array(n);
    this.dist = new Float32Array(n);
    this.weight = new Uint8Array(n);
    list.forEach(([d, a, b, side], i) => {
      this.along[i] = a;
      this.aside[i] = b;
      this.lower[i] = side;
      this.dist[i] = d;
      this.weight[i] = a === 0 ? 1 : a === b ? 3 : 6;
      this.ids.set(Lattice.key(a, b, side), i);
    });
    this.near = new Int32Array(n * 6);
    const colors: number[][] = [[], [], []];
    for (let i = 0; i < n; i++) {
      const [q, r] = this.axial(i);
      NEIGHBORS.forEach(([x, y], j) => {
        const k = this.find(q + x, r + y, this.lower[i]);
        this.near[i * 6 + j] = k < 0 ? i : k;
      });
      colors[mod(q - r, 3)].push(i);
    }
    this.colors = colors.map((c) => Int32Array.from(c));
    this.borders = [0, 1].map((side) =>
      Array.from({ length: (X >> 1) + 4 }, (_, a) => (a ? (this.ids.get(Lattice.key(a, a, side)) ?? -1) : 0)),
    );
  }

  private static key(a: number, b: number, side: number): number {
    return (a * 1024 + b) * 2 + side;
  }

  /** 番号 → 軸の座標 */
  axial(i: number): [q: number, r: number] {
    const a = this.along[i],
      b = this.aside[i];
    return this.lower[i] ? [a + b, -b] : [a, b];
  }

  /** 番号 → 平面の座標（枝の向きが x） */
  xy(i: number): [x: number, y: number] {
    const [q, r] = this.axial(i);
    return [q + r / 2, r * ROOT3_2];
  }

  /** 軸の座標 → 番号。枝の範囲の外の点は、形が 6 回対称だとみなして中へ折り返す。side は折り返した点を置く側 */
  find(q: number, r: number, side = 0): number {
    const x = Math.abs(q),
      y = Math.abs(r),
      z = Math.abs(q + r),
      lo = Math.min(x, y, z),
      a = Math.max(x, y, z) - lo,
      inside = q > 0 && (r >= 0 ? r <= q : -2 * r <= q);
    return this.ids.get(Lattice.key(a, lo, lo === 0 ? 0 : inside ? Number(r < 0) : side)) ?? -1;
  }
}

/** 描く画素の 1 つ: [中心からの距離, x, y] */
export type Texel = readonly [dist: number, x: number, y: number];

/** 枝 arm（0〜5）が受け持つ画素を、中心から近い順に並べる。計算する側と描く側で同じ並びを使う */
export function texels(arm: number, radius: number): Texel[] {
  const list: Texel[] = [];
  for (let y = -radius; y <= radius; y++)
    for (let x = -radius; x <= radius; x++) {
      const d = Math.hypot(x, y);
      if (d > radius) continue;
      const k = d === 0 ? 0 : Math.floor((Math.atan2(y, x) / (Math.PI / 3) + 0.5 + 6) % 6) % 6;
      if (k === arm) list.push([d, x, y]);
    }
  return list.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
}

/** 並びのうち、中心から r までにある画素の数 */
export function countWithin(list: readonly Texel[], r: number): number {
  let lo = 0,
    hi = list.length;
  while (lo < hi) {
    const c = (lo + hi) >> 1;
    if (list[c][0] <= r) lo = c + 1;
    else hi = c;
  }
  return lo;
}
/** 画素の並びの半径。結晶の半径より少し広くとる */
export const texelRadius = (radius: number): number => Math.round(radius * 1.02) + 4;
