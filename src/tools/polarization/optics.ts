/** 反射・散乱・偏光板で、光の振動がどれだけかたよるか */
import { D2R } from './vec';

export const N_WATER = 1.333;
export const N_GLASS = 1.52;
/** 太陽と 90° 離れた空の偏光度。よく晴れた日の実測に近い値 */
export const SKY_MAX = 0.8;

/**
 * 空気から屈折率 n の面へ、入射角の余弦 ci で当たった光の反射率（フレネルの式）。
 * rs は面に平行な振動、rp はそれと直角の振動
 */
export function fresnel(ci: number, n: number): { rs: number; rp: number } {
  const st = Math.sqrt(1 - ci * ci) / n;
  const ct = Math.sqrt(1 - st * st);
  const s = (ci - n * ct) / (ci + n * ct);
  const p = (n * ci - ct) / (n * ci + ct);
  return { rs: s * s, rp: p * p };
}
/** 表と裏の 2 つの面で反射を繰り返す板ガラスの反射率。r は 1 つの面の反射率 */
export const pane = (r: number): number => (2 * r) / (1 + r);
/** 反射した光の振動が面に平行な向きだけになる入射角 [度] */
export const brewster = (n: number): number => Math.atan(n) / D2R;
/** 青空の光の偏光度。c は太陽の向きと見る向きの角度の余弦 */
export const skyDegree = (c: number): number => (SKY_MAX * (1 - c * c)) / (1 + c * c);
/** 振動の向きがそろった光が、a [度] 傾いた偏光板を通る割合（マリュスの法則） */
export const malus = (a: number): number => Math.cos(a * D2R) ** 2;

/** 真っ黒になる条件の見下ろす角度 [度]。水面のブリュースター角の残り */
export const BEST_PITCH = 37;
