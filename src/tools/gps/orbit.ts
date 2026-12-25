/**
 * 衛星の位置と、地上から見える衛星。
 * 配置は SPS PS 第 5 版の表 3.2-1（標準の 24 機）を、2017 年 1 月 1 日 0 時 UTC の緯度引数に直した表 A.2-3 の値、
 * 地球の自転と光の速さは IS-GPS-200N の値を使う
 */
import { D2R } from '@lib/geo/projection';

/** 光の速さ [m/s] */
export const C = 299792458;
/** 地球の半径 [m]。WGS 84 の赤道の半径で、地球は球とする */
export const RE = 6378137;
/** 軌道の半径 [m] と、赤道からの傾き */
export const ORBIT = 26559800;
const TILT = 55 * D2R;
/** 地球の自転 [rad/s] */
export const SPIN = 7.2921151467e-5;
/** 2017-01-01 00:00:00 UTC のグリニッジの時角。表の値は 17 秒前の時刻のもの */
const SIDEREAL0 = 100.765 * D2R + 17 * SPIN;

/** 名前・昇交点赤経・緯度引数 [°] */
export const SLOTS: readonly (readonly [string, number, number])[] = [
  ['A1', 288.85, 239.68],
  ['A2', 288.85, 133.34],
  ['A3', 288.85, 343.24],
  ['A4', 288.85, 13.36],
  ['B1', 348.85, 52.52],
  ['B2', 348.85, 144.9],
  ['B3', 348.85, 281.54],
  ['B4', 348.85, 175.94],
  ['C1', 48.85, 83.44],
  ['C2', 48.85, 343.36],
  ['C3', 48.85, 311.22],
  ['C4', 48.85, 213.12],
  ['D1', 108.85, 106.78],
  ['D2', 108.85, 237],
  ['D3', 108.85, 6.72],
  ['D4', 108.85, 138.92],
  ['E1', 168.85, 168.6],
  ['E2', 168.85, 274.16],
  ['E3', 168.85, 37.62],
  ['E4', 168.85, 305.24],
  ['F1', 228.85, 210.44],
  ['F2', 228.85, 316.78],
  ['F3', 228.85, 76.76],
  ['F4', 228.85, 106.9],
];

export type V3 = readonly [number, number, number];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => add(a, b, -1);
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => scale(a, 1 / (len(a) || 1));
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** i 番の衛星の、t 秒後の位置 [m]。地球に固定した座標。1 周は半恒星日 */
export function satAt(i: number, t: number): V3 {
  const [, node, lat0] = SLOTS[i],
    u = lat0 * D2R + 2 * SPIN * t,
    o = node * D2R - SIDEREAL0 - SPIN * t,
    x = Math.cos(u),
    y = Math.sin(u) * Math.cos(TILT);
  return [
    ORBIT * (x * Math.cos(o) - y * Math.sin(o)),
    ORBIT * (x * Math.sin(o) + y * Math.cos(o)),
    ORBIT * Math.sin(u) * Math.sin(TILT),
  ];
}

/** 地上の地点と、そこでの東・北・上の向き */
export interface Site {
  pos: V3;
  e: V3;
  n: V3;
  u: V3;
}
/** 緯度・経度 [°] の地点 */
export function site(lat: number, lon: number): Site {
  const a = lat * D2R,
    b = lon * D2R,
    u: V3 = [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)],
    e: V3 = [-Math.sin(b), Math.cos(b), 0];
  return { u, e, n: cross(u, e), pos: scale(u, RE) };
}

export interface Sat {
  name: string;
  /** 地球に固定した座標での位置 [m] */
  ecef: V3;
  /** 地点から見た位置 [m]。東・北・上 */
  p: V3;
  /** 地点からの距離 [m] */
  r: number;
  /** 方位と高さ [°] */
  az: number;
  el: number;
}
/** 地点 s から、高さ mask [°] より上に見える衛星。5° は SPS PS が受信の条件にしている高さ */
export function sky(s: Site, t: number, mask = 5): Sat[] {
  return SLOTS.map(([name], i): Sat => {
    const ecef = satAt(i, t),
      v = sub(ecef, s.pos),
      p: V3 = [dot(v, s.e), dot(v, s.n), dot(v, s.u)],
      r = len(p);
    return { name, ecef, p, r, az: (Math.atan2(p[0], p[1]) / D2R + 360) % 360, el: Math.asin(p[2] / r) / D2R };
  }).filter((q) => q.el >= mask);
}
