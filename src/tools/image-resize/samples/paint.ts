/** 式で画像を描く道具 */
import { type Img, mkImg, type Px } from '../resample';

export type Col = readonly [number, number, number];

/** ss × ss の副画素を平均して描く */
export function paint(w: number, h: number, f: (x: number, y: number) => Col, ss = 1): Img {
  const d: Px = new Uint8ClampedArray(w * h * 4),
    k = 255 / (ss * ss);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let r = 0,
        g = 0,
        b = 0;
      for (let j = 0; j < ss; j++)
        for (let i = 0; i < ss; i++) {
          const c = f(x + (i + 0.5) / ss, y + (j + 0.5) / ss);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      const p = (y * w + x) * 4;
      d[p] = r * k;
      d[p + 1] = g * k;
      d[p + 2] = b * k;
      d[p + 3] = 255;
    }
  return mkImg(w, h, d);
}
