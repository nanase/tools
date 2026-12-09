/** フォーカシングマスクのページの画像: 読み込んだ画像を明るさや線形 sRGB の配列にする */

import type { Img } from './optics';
import type { Raster } from './source';

/** 読み込んだ画像の明るさ（1 辺 SRC_N の正方形、0〜1、行は上から） */
export const SRC_N = 512;
/** 画像を正方形に収め（縦横比は保ち、余りは黒）、明るさにする。透明な所は黒とみなす */
export function luminance(img: CanvasImageSource, w: number, h: number): Float32Array {
  const cv = document.createElement('canvas');
  cv.width = cv.height = SRC_N;
  const ctx = cv.getContext('2d');
  const L = new Float32Array(SRC_N * SRC_N);
  if (!ctx) return L;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, SRC_N, SRC_N);
  const k = SRC_N / Math.max(w, h),
    dw = w * k,
    dh = h * k;
  ctx.drawImage(img, (SRC_N - dw) / 2, (SRC_N - dh) / 2, dw, dh);
  const d = ctx.getImageData(0, 0, SRC_N, SRC_N).data,
    lin = (c: number) => {
      const x = c / 255;
      return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    };
  /* 明るさは sRGB を線形に戻した輝度を、もう一度 sRGB の明るさの尺度にしたもの（見た目の明るさに近い） */
  for (let i = 0; i < L.length; i++) {
    const Y = 0.2126 * lin(d[i * 4]) + 0.7152 * lin(d[i * 4 + 1]) + 0.0722 * lin(d[i * 4 + 2]);
    L[i] = Y <= 0.0031308 ? 12.92 * Y : 1.055 * Y ** (1 / 2.4) - 0.055;
  }
  return L;
}
/** 光源の画像の長い辺の上限（画素） */
const SRC_MAX = 1024;
/** 画像を長い辺 m 画素までに縮め、線形 sRGB にする。透明な所は黒とみなす */
export function toRaster(img: CanvasImageSource, w: number, h: number, m = SRC_MAX): Raster {
  const k = Math.min(1, m / Math.max(w, h)),
    W = Math.max(1, Math.round(w * k)),
    H = Math.max(1, Math.round(h * k)),
    cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d'),
    r = new Float32Array(W * H),
    g = new Float32Array(W * H),
    b = new Float32Array(W * H);
  if (!ctx) return { w: W, h: H, r, g, b };
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data,
    lin = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    lin[i] = x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  }
  for (let i = 0; i < W * H; i++) {
    r[i] = lin[d[i * 4]];
    g[i] = lin[d[i * 4 + 1]];
    b[i] = lin[d[i * 4 + 2]];
  }
  return { w: W, h: H, r, g, b };
}
/** 明るさ（線形 sRGB の輝度） */
export function lum(p: Img): Float64Array {
  const Y = new Float64Array(p.n * p.n);
  for (let i = 0; i < Y.length; i++) Y[i] = 0.2126 * p.r[i] + 0.7152 * p.g[i] + 0.0722 * p.b[i];
  return Y;
}
