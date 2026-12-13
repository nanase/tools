/**
 * 画質の指標と画像の下調べ。PSNR は、透明な所を背景色で塗った RGBA どうしで測る
 * （透明を持てない JPEG と、透明を残す PNG・WebP を同じ物差しで比べるため）
 */
import { powerDb } from '@lib/num/db';

/** 背景色 [R, G, B] */
export type Rgb = readonly [number, number, number];

/** 透明な所を背景色で塗った RGBA（α はすべて 255） */
export function composite(rgba: ArrayLike<number>, bg: Rgb): Uint8ClampedArray {
  const o = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a === 255) {
      o[i] = rgba[i];
      o[i + 1] = rgba[i + 1];
      o[i + 2] = rgba[i + 2];
    } else {
      const k = a / 255;
      o[i] = rgba[i] * k + bg[0] * (1 - k);
      o[i + 1] = rgba[i + 1] * k + bg[1] * (1 - k);
      o[i + 2] = rgba[i + 2] * k + bg[2] * (1 - k);
    }
    o[i + 3] = 255;
  }
  return o;
}

/** 元の画像との差 */
export interface Errors {
  /** R・G・B の 3 チャンネルの差の PSNR [dB]（一致すれば Infinity） */
  rgb: number;
  /** JFIF の Y（明るさ）の差の PSNR [dB] */
  y: number;
  /** チャンネルの差の絶対値の最大（0〜255） */
  max: number;
}

const psnrOf = (mse: number): number => (mse > 0 ? powerDb((255 * 255) / mse) : Infinity);

/** 2 つの RGBA（どちらも背景色で塗ったもの）の差。RGB と Y の PSNR を 1 回の走査で測る */
export function errors(a: ArrayLike<number>, b: ArrayLike<number>): Errors {
  let sRgb = 0,
    sY = 0,
    max = 0;
  const n = Math.min(a.length, b.length) >> 2;
  for (let i = 0; i < n * 4; i += 4) {
    const dr = a[i] - b[i],
      dg = a[i + 1] - b[i + 1],
      db = a[i + 2] - b[i + 2],
      dy = 0.299 * dr + 0.587 * dg + 0.114 * db;
    sRgb += dr * dr + dg * dg + db * db;
    sY += dy * dy;
    const m = Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db));
    if (m > max) max = m;
  }
  return n ? { rgb: psnrOf(sRgb / (n * 3)), y: psnrOf(sY / n), max } : { rgb: Infinity, y: Infinity, max: 0 };
}

/** 差の画像: 128 を 0 として、差を gain 倍した RGB */
export function diffImage(a: ArrayLike<number>, b: ArrayLike<number>, gain: number): Uint8ClampedArray {
  const o = new Uint8ClampedArray(a.length);
  for (let i = 0; i < a.length; i += 4) {
    o[i] = 128 + (b[i] - a[i]) * gain;
    o[i + 1] = 128 + (b[i + 1] - a[i + 1]) * gain;
    o[i + 2] = 128 + (b[i + 2] - a[i + 2]) * gain;
    o[i + 3] = 255;
  }
  return o;
}

/** 画像の下調べ。可逆の PNG で使える色の型を決めるのに使う */
export interface Info {
  /** すべての画素が不透明 */
  opaque: boolean;
  /** α が 0 と 255 だけ */
  binaryAlpha: boolean;
  /** すべての画素が R = G = B（α 0 の画素は数えない） */
  gray: boolean;
  /** グレーの値を落とさずに表せる最も小さい深度（1・2・4・8。グレーでなければ 8） */
  grayDepth: 1 | 2 | 4 | 8;
  /** RGBA の色の数（257 で数えるのをやめる。α 0 の画素は 1 色にまとめる） */
  colors: number;
}

/** 深度 d で表せる 8 ビットの値か（d ビットへ縮めて戻すと同じ値になる） */
const fitsDepth = (v: number, d: number): boolean => {
  const m = (1 << d) - 1;
  return Math.round((Math.round((v * m) / 255) * 255) / m) === v;
};

export function analyze(rgba: ArrayLike<number>): Info {
  let opaque = true,
    binaryAlpha = true,
    gray = true;
  const depthOk = [true, true, true];
  const seen = new Set<number>();
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a !== 255) {
      opaque = false;
      if (a !== 0) binaryAlpha = false;
    }
    if (a === 0) {
      if (seen.size <= 256) seen.add(-1);
      continue;
    }
    const r = rgba[i],
      g = rgba[i + 1],
      b = rgba[i + 2];
    if (gray && (r !== g || g !== b)) gray = false;
    if (gray)
      [1, 2, 4].forEach((d, k) => {
        if (depthOk[k] && !fitsDepth(r, d)) depthOk[k] = false;
      });
    if (seen.size <= 256) seen.add(((r << 16) | (g << 8) | b) * 256 + a);
  }
  const grayDepth = !gray ? 8 : depthOk[0] ? 1 : depthOk[1] ? 2 : depthOk[2] ? 4 : 8;
  return { opaque, binaryAlpha, gray, grayDepth, colors: Math.min(257, seen.size) };
}

/** 色の数を表せる最も小さいパレットの深度 */
export const paletteDepth = (colors: number): 1 | 2 | 4 | 8 =>
  colors <= 2 ? 1 : colors <= 4 ? 2 : colors <= 16 ? 4 : 8;
