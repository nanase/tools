/** カメラの道すじ。宇宙のシーンごとの置き場所と、街から宇宙へ上る高さの変わり方 */
import { RE } from './orbit';

export type Scene = 'rx' | 'orbit' | 'wave' | 'clock';
/** 通りの奥の方位 [°] */
export const HEAD = (277 * Math.PI) / 180;
/** 宇宙のシーンのカメラ。tr は地球の中心から見る点までの高さ [m]、向きは [rad]、fov は縦の画角の半分の正接 */
export interface Pose {
  tr: number;
  yaw: number;
  pitch: number;
  dist: number;
  tan: number;
  ox: number;
  oy: number;
}
export const D = Math.PI / 180;
export const POSES: Record<Exclude<Scene, 'rx'>, Pose> = {
  orbit: { tr: 0, yaw: 14 * D, pitch: 50 * D, dist: 90e6, tan: 0.33, ox: 0, oy: -0.02 },
  wave: { tr: RE + 4e6, yaw: -32 * D, pitch: 82 * D, dist: 76e6, tan: 0.34, ox: 0, oy: 0.02 },
  clock: { tr: RE, yaw: 0, pitch: 64 * D, dist: 12.5e6, tan: 0.36, ox: 0.3, oy: -0.04 },
};
/**
 * 信号のシーンで、左下の「届くまでの時間」に衛星が隠れないよう、絵を右へずらす量と縮める比。w は図の幅 [CSS の画素]。
 * 衛星は絵の中心から左へ 186、右へ 310 画素の間に並び、左下の表示は番号の幅も入れて 382 画素を占める
 */
export function dodge(w: number): { ox: number; k: number } {
  const k = Math.min(1, (w - 382) / 496);
  return { ox: (2 * Math.max(0, 382 + 186 * k - w / 2)) / w, k };
}
/** 上るとき・下りるときの長さ [s]、宇宙のシーンの間の長さ */
export const RISE = 7;
export const GLIDE = 3.6;
export const ease = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 地上からの高さの対数。雲の中で大きく進む */
const KEY: readonly (readonly [number, number])[] = [
  [0, 0.43],
  [0.2, 1.75],
  [0.38, 2.85],
  [0.56, 6.25],
  [1, 7.6],
];
export function climb(t: number, end: number): number {
  const k = KEY.map(([x, y], i) => [x, i === KEY.length - 1 ? end : y]),
    m = k.map((_, i) =>
      i === 0 || i === k.length - 1 ? 0 : (k[i + 1][1] - k[i - 1][1]) / (k[i + 1][0] - k[i - 1][0]),
    );
  m[1] = 7;
  m[2] = 11;
  m[3] = Math.min(m[3], 7);
  let i = 0;
  while (i < k.length - 2 && t > k[i + 1][0]) i++;
  const h = k[i + 1][0] - k[i][0],
    u = (t - k[i][0]) / h,
    a = 2 * u ** 3 - 3 * u * u + 1,
    b = u ** 3 - 2 * u * u + u;
  return a * k[i][1] + b * h * m[i] + (1 - a) * k[i + 1][1] + (u ** 3 - u * u) * h * m[i + 1];
}
