/** 描いた明るさに、1 画素の星とノイズを足して 0〜255 にする */
import { gaussOneMinus, mulberry32 } from '../../src/lib/num/rng';

const W = 256;
/** 1 区画目の星 [x, y] */
const STARS: readonly (readonly [number, number])[] = [
  [7, 9],
  [20, 6],
  [33, 13],
  [57, 7],
  [50, 24],
  [9, 30],
  [27, 25],
  [59, 41],
];

export function finish(src: number[]): number[] {
  const v = src.map((x) => Math.min(1, Math.max(0, x)) ** 0.8),
    r = mulberry32(5);
  for (const [x, y] of STARS) v[y * W + x] = 1;
  /* 8 区画目はごま塩ノイズ（白・黒 5 % ずつ）、10 区画目はガウスノイズ（σ 0.1） */
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const u = r(),
        a = (64 + y) * W + 192 + x;
      if (u < 0.05) v[a] = 0;
      else if (u < 0.1) v[a] = 1;
      v[(128 + y) * W + 64 + x] += 0.1 * gaussOneMinus(r);
    }
  return v.map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255));
}
