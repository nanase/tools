/**
 * GIF のページのサンプル画像。どれも式か、文字を並べた図から描き、毎回同じ画素になる。
 * - ドット絵（カワセミ・ロケット・猫）: 24×24 以下・8 色以下。1 符号ずつ追える大きさ
 * - 織物と編み物: 同じ模様の繰り返し。辞書の列が長く育つ
 * - 写真風: 色が多く、減色と誤差拡散の差が出る（PNG のサンプル画像を縮める）
 */
import { parseRgb } from '@lib/gfx/color';
import { PHOTO_H, PHOTO_W, sunset } from '@lib/imgfmt/png/samples';
import type { SampleId } from './params';
import { knit, tartan } from './patterns';
import { CAT, KINGFISHER, ROCKET, type Sprite } from './sprites';

export interface Picture {
  w: number;
  h: number;
  rgba: Uint8ClampedArray;
}

/** 文字を並べた図を RGBA へ。「.」は透明 */
function fromArt({ art, colors }: Sprite): Picture {
  const h = art.length,
    w = art[0].length,
    d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = art[y][x];
      if (c === '.') continue;
      d.set([...parseRgb(`#${colors[c]}`), 255], (y * w + x) * 4);
    }
  return { w, h, rgba: d };
}

const CLOTH_W = 96;
const CLOTH_H = 64;
const cloth = (f: (w: number, h: number) => Uint8ClampedArray): Picture => ({
  w: CLOTH_W,
  h: CLOTH_H,
  rgba: f(CLOTH_W, CLOTH_H),
});

/** 写真風: PNG のサンプル画像を 2×2 の平均で半分にする */
function soft(): Picture {
  const s = sunset(),
    w = PHOTO_W / 2,
    h = PHOTO_H / 2,
    d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        let a = 0;
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) a += s[((y * 2 + j) * PHOTO_W + x * 2 + i) * 4 + c];
        d[(y * w + x) * 4 + c] = a / 4;
      }
      d[(y * w + x) * 4 + 3] = 255;
    }
  return { w, h, rgba: d };
}

/** サンプル画像を描く関数 */
export const SAMPLES: Record<SampleId, () => Picture> = {
  kingfisher: () => fromArt(KINGFISHER),
  rocket: () => fromArt(ROCKET),
  cat: () => fromArt(CAT),
  tartan: () => cloth(tartan),
  knit: () => cloth(knit),
  soft,
};
