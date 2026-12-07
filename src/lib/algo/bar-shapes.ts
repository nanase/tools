/** バーの並び（初期値の形）。データ構造・探索のページで共有する */
export const SHAPES = [
  ['ramp', '右上がり'],
  ['down', '右下がり'],
  ['saw', 'のこぎり'],
  ['rand', 'ランダム'],
] as const;
export type BarShape = (typeof SHAPES)[number][0];

/** 表示の位置 x（0〜1）のバーの高さ（0〜1）。ランダムは r で決める */
export function shapeAt(k: BarShape, x: number, r: () => number): number {
  if (k === 'ramp') return 0.08 + x * 0.92;
  if (k === 'down') return 1 - x * 0.92;
  if (k === 'saw') return 0.1 + ((x * 3) % 1) * 0.9;
  return 0.1 + r() * 0.9;
}
