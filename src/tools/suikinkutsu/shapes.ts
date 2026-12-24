/** かめの形。長さは cm で、y は縁（下）からの高さ */
import type { Wall } from './mesh';

/** 天井（穴の下の口）の高さ [cm]。地面が 0 */
export const CEIL = -8.5;

export type ShapeId = 'kame' | 'bell' | 'tube' | 'taper';
export interface Shape {
  id: ShapeId;
  name: string;
  note: string;
}
export const SHAPES: readonly Shape[] = [
  { id: 'kame', name: '水がめ', note: '底に穴をあけた水がめを伏せた形' },
  { id: 'bell', name: '釣り鐘', note: '天井が丸い形' },
  { id: 'tube', name: '円筒', note: '壁がまっすぐで天井が平らな形' },
  { id: 'taper', name: 'すそ広がり', note: '上がすぼまった形' },
];
/** 内側の線を決める点 [最大の半径に対する割合, 高さの割合]。上へ順に並べる */
export type Curve = readonly (readonly [number, number])[];
/** 高さ from から天井までの、だ円の 4 分の 1 */
const arc = (n: number, from: number): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = ((i / n) * Math.PI) / 2;
    return [Math.cos(t), from + (1 - from) * Math.sin(t)];
  });
/** b での傾き。前後の点 a・c から決め、間の線が点の値を行き過ぎないように抑える */
const slope = (a: number, b: number, c: number): number => {
  const p = b - a,
    q = c - b;
  return p * q <= 0 ? 0 : Math.sign(p) * Math.min(Math.abs(p + q) / 2, 3 * Math.abs(p), 3 * Math.abs(q));
};
/** 点を通るなめらかな線。点の間を n 等分する */
export const smooth = (p: [number, number][], n = 4): [number, number][] => {
  const o: [number, number][] = [],
    end = p.length - 1,
    /** i 番目の点の傾き。両端は、隣の点との差の半分にする */
    tan = (i: number, j: 0 | 1): number =>
      i === 0 || i === end
        ? (p[Math.min(end, i + 1)][j] - p[Math.max(0, i - 1)][j]) / 2
        : slope(p[i - 1][j], p[i][j], p[i + 1][j]);
  for (let i = 0; i < end; i++)
    for (let k = 0; k < n; k++) {
      const t = k / n,
        f = (j: 0 | 1): number => {
          const b = p[i][j],
            d = p[i + 1][j] - b,
            u = tan(i, j),
            v = tan(i + 1, j);
          return b + t * (u + t * (3 * d - 2 * u - v + t * (u + v - 2 * d)));
        };
      o.push([f(0), f(1)]);
    }
  o.push(p[end]);
  return o;
};
export const CURVES: Readonly<Record<ShapeId, Curve>> = {
  kame: [
    ...smooth([
      [0.8, 0],
      [0.9, 0.12],
      [0.985, 0.32],
      [1, 0.5],
      [0.95, 0.7],
      [0.82, 0.87],
      [0.66, 0.97],
      [0.58, 0.995],
    ]),
    [0.55, 1],
    [0, 1],
  ],
  bell: [[1, 0], ...arc(26, 0.56)],
  tube: [
    [1, 0],
    [1, 0.985],
    [0.98, 1],
    [0, 1],
  ],
  taper: [
    [1, 0],
    [0.7, 0.93],
    [0.62, 0.975],
    [0.45, 0.99],
    [0, 1],
  ],
};
/** 高さ y（割合）での内側の半径（割合） */
export function radiusAt(c: Curve, y: number): number {
  if (y <= c[0][1]) return c[0][0];
  for (let i = 1; i < c.length; i++) {
    const a = c[i - 1],
      b = c[i];
    if (y <= b[1] && b[1] > a[1]) return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]);
  }
  return 0;
}
export interface Jar {
  curve: Curve;
  /** 内径の半分と内側の高さ [cm] */
  a: number;
  h: number;
  /** 水の深さ [cm] */
  w: number;
}
/** 水面から上の壁の線 [m]。cavity.ts に渡す */
export function wallOf(j: Jar): Wall {
  const y0 = j.w / j.h,
    out: [number, number][] = [[(radiusAt(j.curve, y0) * j.a) / 100, 0]];
  for (const [r, y] of j.curve) if (y > y0 + 0.004) out.push([(r * j.a) / 100, ((y - y0) * j.h) / 100]);
  return out;
}
/** 天井から水面までの高さ [m] */
export const airOf = (j: Jar): number => (j.h - j.w) / 100;
