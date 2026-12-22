/** 地図の地形。音の明るさ（倍音の重心）を標高とみなし、色と陰影で表す */
import { fftArrays } from '@lib/dsp/fft';
import { type Form, placeAt, VW } from './form';
import { shapeOf } from './wave';

export type Rgb = readonly [number, number, number];
/** 地形の色。ramp は低い所から高い所へ並べる */
export interface Palette {
  ramp: readonly Rgb[];
  /** 陰影の強さ */
  relief: number;
}

const N = 256,
  /** 重心に数える倍音の本数 */
  HARMONICS = 40;
/** 音の明るさ。倍音の重心の対数で、正弦波は 0 */
export function brightness(s: Form): number {
  const re = Float64Array.from(shapeOf(s, N)),
    im = new Float64Array(N);
  fftArrays(re, im);
  let sum = 0,
    moment = 0;
  for (let k = 1; k <= HARMONICS; k++) {
    const a = Math.hypot(re[k], im[k]) ** 1.4;
    sum += a;
    moment += a * k;
  }
  return Math.log2(moment / (sum + 1e-9));
}

const COLS = 16,
  ROWS = 28;
/** 格子の値を、まわり 8 点と重み 1・2・4 で平均する */
function blur(v: Float32Array): Float32Array {
  const at = (i: number, j: number): number =>
    v[Math.min(ROWS, Math.max(0, j)) * (COLS + 1) + Math.min(COLS, Math.max(0, i))];
  return v.map((_, o) => {
    const i = o % (COLS + 1),
      j = Math.floor(o / (COLS + 1));
    let sum = 0;
    for (const [d, k] of [
      [-1, 1],
      [0, 2],
      [1, 1],
    ])
      sum += k * (at(i - 1, j + d) + 2 * at(i, j + d) + at(i + 1, j + d));
    return sum / 16;
  });
}
/**
 * 段の数が steps の地図の、標高（0〜1）を返す関数を作る。明るさは高い側に偏り、そのままでは大半が同じ色になるので、
 * 格子の中での順位を混ぜて広げる
 */
export function elevation(steps: number): (x: number, y: number) => number {
  const w = COLS + 1,
    v = Float32Array.from({ length: w * (ROWS + 1) }, (_, i) =>
      brightness({ x: (i % w) / COLS, y: 1 - (2 * Math.floor(i / w)) / ROWS, steps }),
    ),
    sorted = v.slice().sort(),
    top = sorted[sorted.length - 1] || 1,
    /* 格子の点ごとの細かな差は、筋に見えるのでならす */
    z = blur(v.map((b) => 0.35 * (b / top) + (0.65 * sorted.findIndex((q) => q >= b)) / sorted.length));
  return (x, y) => {
    const gx = x * COLS,
      gy = ((1 - y) / 2) * ROWS,
      i = Math.min(COLS - 1, Math.floor(gx)),
      j = Math.min(ROWS - 1, Math.floor(gy)),
      a = gx - i,
      b = gy - j,
      o = j * w + i;
    return (z[o] * (1 - a) + z[o + 1] * a) * (1 - b) + (z[o + w] * (1 - a) + z[o + w + 1] * a) * b;
  };
}

/** 格子の折れ目が見えないように、縦横に箱形の平均を 3 回かける */
function smooth(z: Float32Array, w: number, h: number, r: number): void {
  const pass = (n: number, m: number, sn: number, sm: number): void => {
    const row = new Float32Array(n);
    for (let j = 0; j < m; j++) {
      const at = (i: number): number => z[j * sm + Math.min(n - 1, Math.max(0, i)) * sn];
      let a = 0;
      for (let i = -r; i <= r; i++) a += at(i);
      for (let i = 0; i < n; i++) {
        row[i] = a / (2 * r + 1);
        a += at(i + r + 1) - at(i - r);
      }
      for (let i = 0; i < n; i++) z[j * sm + i * sn] = row[i];
    }
  };
  for (let k = 0; k < 3; k++) {
    pass(w, h, 1, w);
    pass(h, w, w, 1);
  }
}

/** 色を塗り分ける段の数 */
const BANDS = 15;
/** 地形を横 w・縦 h の画像に描く。輪郭は切り抜かない */
export function paintTerrain(steps: number, w: number, h: number, pal: Palette): ImageData {
  const img = new ImageData(w, h),
    height = elevation(steps),
    k = VW / w,
    /* 傾きを測るため、右と下に 1 列ずつ余分に取る */
    zw = w + 1,
    z = new Float32Array(zw * (h + 1)),
    last = pal.ramp.length - 1;
  for (let j = 0; j <= h; j++)
    for (let i = 0; i < zw; i++) {
      const p = placeAt(i * k, j * k);
      z[j * zw + i] = height(p.x, p.y);
    }
  smooth(z, zw, h + 1, Math.round(9 / k));
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const o = j * zw + i,
        q = (j * w + i) * 4,
        e = Math.min(1, Math.max(0, z[o])),
        slope = (z[o + 1] + z[o + zw] - 2 * z[o]) / k,
        shade = 1 - Math.max(-0.22, Math.min(0.22, slope * 26)) * pal.relief,
        /* 段の色となめらかな色を混ぜる */
        t = Math.min(0.999, ((Math.floor(e * BANDS) + 0.5) / BANDS) * 0.6 + e * 0.4) * last,
        r = Math.floor(t);
      for (let a = 0; a < 3; a++)
        img.data[q + a] = (pal.ramp[r][a] * (1 - t + r) + pal.ramp[r + 1][a] * (t - r)) * shade;
      img.data[q + 3] = 255;
    }
  return img;
}
