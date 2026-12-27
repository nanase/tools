/** ドット絵を描く道具。色は 0xRRGGBB、点は格子にそろえる */
import { type Img, mkImg, type Px } from '../resample';

export interface Dots {
  w: number;
  h: number;
  px(x: number, y: number, c: number): void;
  rect(x: number, y: number, w: number, h: number, c: number): void;
  /** 文字ごとの色で並べた絵。空白は塗らない。flip で左右を返す */
  spr(x: number, y: number, rows: readonly string[], pal: Record<string, number>, flip?: boolean): void;
  /** 丸みのある塊。左上から光を当て、ramp（暗い順）の色を選ぶ。境目は市松に混ぜる */
  ball(cx: number, cy: number, rx: number, ry: number, ramp: readonly number[], bump?: number): void;
  get(x: number, y: number): number;
  img(): Img;
}
/** シードを固定した乱数（0〜1） */
export const rnd = (x: number, y: number): number => {
  let n = (x * 374761393 + y * 668265263 + 97) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
};

export function dots(w: number, h: number): Dots {
  const a = new Uint32Array(w * h),
    px = (x: number, y: number, c: number): void => {
      if (x >= 0 && y >= 0 && x < w && y < h) a[Math.floor(y) * w + Math.floor(x)] = c;
    },
    rect = (x: number, y: number, ww: number, hh: number, c: number): void => {
      for (let j = y; j < y + hh; j++) for (let i = x; i < x + ww; i++) px(i, j, c);
    };
  return {
    w,
    h,
    px,
    rect,
    spr(x, y, rows, pal, flip) {
      rows.forEach((r, j) => {
        [...r].forEach((c, i) => {
          if (c !== ' ') px(flip ? x + r.length - 1 - i : x + i, y + j, pal[c]);
        });
      });
    },
    ball(cx, cy, rx, ry, ramp, bump = 0) {
      for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
        for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
          const u = (x + 0.5 - cx) / rx,
            v = (y + 0.5 - cy) / ry,
            r = u * u + v * v;
          if (r > 1) continue;
          const l = (-u * 0.55 - v * 0.75 + Math.sqrt(1 - r) * 0.45 + 1) / 2 + bump * (rnd(x >> 1, y >> 1) - 0.5),
            t = l * ramp.length - 0.25 + ((x + y) & 1 ? 0.18 : -0.18);
          px(x, y, ramp[Math.max(0, Math.min(ramp.length - 1, Math.floor(t)))]);
        }
    },
    get: (x, y) => a[y * w + x],
    img() {
      const d: Px = new Uint8ClampedArray(w * h * 4);
      a.forEach((c, i) => {
        d.set([c >> 16, (c >> 8) & 255, c & 255, 255], i * 4);
      });
      return mkImg(w, h, d);
    },
  };
}
