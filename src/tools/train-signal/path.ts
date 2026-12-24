/** 線路の位置 [m] から、街の図の座標と向きへ。3 本の直線を半円でつないだ S 字にする */
import { LENGTH } from './line';
export const X = 45;
export const ROW = 30;
const R = ROW / 2,
  A = 2 * X,
  B = Math.PI * R;
export const UNIT = LENGTH / (3 * A + 2 * B);
export interface At {
  x: number;
  y: number;
  hx: number;
  hy: number;
}
export function pathAt(m: number): At {
  let s = m / UNIT;
  if (s <= A) return { x: -X + s, y: -ROW, hx: 1, hy: 0 };
  s -= A;
  if (s < B) {
    const a = s / R - Math.PI / 2;
    return { x: X + R * Math.cos(a), y: -R + R * Math.sin(a), hx: -Math.sin(a), hy: Math.cos(a) };
  }
  s -= B;
  if (s <= A) return { x: X - s, y: 0, hx: -1, hy: 0 };
  s -= A;
  if (s < B) {
    const a = -Math.PI / 2 - s / R;
    return { x: -X + R * Math.cos(a), y: R + R * Math.sin(a), hx: Math.sin(a), hy: -Math.cos(a) };
  }
  return { x: -X + s - B, y: ROW, hx: 1, hy: 0 };
}
/** 線路の中心から、進む向きの左へ d ずれた点 */
export const beside = (p: At, d: number): { x: number; y: number } => ({ x: p.x + p.hy * d, y: p.y - p.hx * d });
