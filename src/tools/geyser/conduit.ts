/**
 * 間欠泉の縦穴の形。深さは地表の口から測る [m]。
 * 南北の幅は Hutchinson ほか（1997）の図から読み、14.3 m より下と東西の長さは推定した
 */
import { clamp } from '@lib/num/clamp';

/** 縦穴の底の深さと、狭い所の下の端。狭い所より上に溜まる水が重しになる */
export const DEPTH = 22;
export const NECK = 7.3;
/** ふだんの、狭い所の断面積 [m²] */
export const NECK_AREA = 0.1;

export interface Slice {
  /** 南の壁と北の壁の位置 */
  south: number;
  north: number;
  /** 東西の長さ */
  span: number;
}

/** [深さ, 南の壁, 北の壁, 東西の長さ] */
const SHAPE: readonly (readonly [number, number, number, number])[] = [
  [0, -0.34, 0.36, 1],
  [0.9, -0.3, 0.22, 0.95],
  [2, -0.2, 0.18, 0.9],
  [2.8, -0.32, 0.05, 0.9],
  [3.4, -0.36, 0.1, 0.9],
  [4.2, -0.24, 0.12, 0.85],
  [4.9, -0.14, 0.1, 0.8],
  [6, -0.33, 0.14, 0.75],
  [6.6, -0.16, 0.03, 0.95],
  [6.8, -0.12, 0, 1.05],
  [7.2, -0.12, 0, 1.05],
  [7.35, -0.36, 0.42, 1.4],
  [8.4, -0.5, 0.54, 2],
  [9.1, -0.42, 0.4, 1.9],
  [9.3, -0.18, 0.3, 1.7],
  [10.2, -0.16, 0.32, 1.7],
  [10.5, 0.02, 0.5, 2],
  [10.9, -0.04, 1.2, 2.7],
  [12, -0.42, 1.28, 3],
  [12.9, -0.42, 1.2, 2.8],
  [13.7, -0.34, 0.5, 2],
  [14, -0.12, 0.32, 1.3],
  [14.9, -0.2, 0.3, 1.4],
  [16, -0.5, 0.4, 1.8],
  [18, -0.62, 0.5, 1.9],
  [20, -0.5, 0.6, 1.8],
  [21.4, -0.4, 0.4, 1.6],
  [22, -0.2, 0.2, 1.2],
];

/** 深さ d の断面 */
export function sliceAt(d: number): Slice {
  let i = 0;
  while (i < SHAPE.length - 2 && d > SHAPE[i + 1][0]) i++;
  const a = SHAPE[i],
    b = SHAPE[i + 1],
    u = clamp((d - a[0]) / (b[0] - a[0]), 0, 1),
    s = u * u * (3 - 2 * u),
    mix = (k: 1 | 2 | 3): number => a[k] + (b[k] - a[k]) * s;
  return { south: mix(1), north: mix(2), span: mix(3) };
}

/** 東西の長さに掛ける値。1 回に出る水が、実測の平均 27.9 m³ に近くなるように決めた */
const SPAN_SCALE = 0.72;
/** 縦穴の断面積 [m²] */
export function areaAt(d: number): number {
  const { south, north, span } = sliceAt(d);
  return (north - south) * span * SPAN_SCALE;
}

/** 横の空洞の上端・下端の深さと体積 [m³] */
export const SIDE_TOP = 13.4;
const SIDE_BOTTOM = 16.8,
  SIDE_VOLUME = 9;
/** 横の空洞が深さ d で足す断面積 [m²] */
export function sideAreaAt(d: number): number {
  if (d < SIDE_TOP || d > SIDE_BOTTOM) return 0;
  const h = SIDE_BOTTOM - SIDE_TOP,
    u = (d - SIDE_TOP) / h;
  return (SIDE_VOLUME / h) * 1.5 * (1 - (2 * u - 1) ** 2);
}
