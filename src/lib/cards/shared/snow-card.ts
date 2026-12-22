import { clamp } from '../../num/clamp';
import { pl, TAU } from '../draw';

export type XY = [number, number];
/** 結晶の上の点（枝の長さ = 1）を図柄の座標へ移す */
export type Map2 = (x: number, y: number) => XY;

/** 中心 (cx, cy)・横の半径 rx・縦の半径 ry で置く。rot は結晶の向き [rad] */
export const place =
  (cx: number, cy: number, rx: number, ry: number, rot = 0): Map2 =>
  (x, y) => [cx + rx * (x * Math.cos(rot) - y * Math.sin(rot)), cy + ry * (x * Math.sin(rot) + y * Math.cos(rot))];

/** 六角形の輪郭。角が枝の向きになる */
export const hexagon = (m: Map2, r: number): string =>
  `${pl(Array.from({ length: 6 }, (_, i): XY => m(r * Math.cos((i * TAU) / 6), r * Math.sin((i * TAU) / 6))))}Z`;

/** 横枝: [付け根の位置, 伸び切った長さ] */
export type Side = readonly [at: number, len: number];

/**
 * 6 本の枝。先端が u まで伸びたときの幹と横枝の道すじ。
 * 横枝は先端が付け根を過ぎてから、±60 度の向きへ伸びる
 */
export function arms(m: Map2, from: number, u: number, sides: readonly Side[]): string {
  if (u <= from) return '';
  let d = '';
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6,
      at = (r: number, s: number, g: number): XY => {
        const b = a + (g * TAU) / 6;
        return m(r * Math.cos(a) + s * Math.cos(b), r * Math.sin(a) + s * Math.sin(b));
      };
    d += pl([at(from, 0, 0), at(u, 0, 0)]);
    for (const [s, len] of sides) {
      const l = clamp((u - s) * 0.95, 0, len);
      if (l > 0.015) d += pl([at(s, l, -1), at(s, 0, 0), at(s, l, 1)]);
    }
  }
  return d;
}
