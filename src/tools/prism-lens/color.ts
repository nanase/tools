/**
 * 波長の色。CIE 1931 の等色関数の近似（Wyman・Sloan・Shirley 2013）から線形 sRGB にし、負の成分は 0 にする。
 * 白色光は 400〜700 nm を一様に選び、平均が白（各成分 1）になるよう重みを決める
 */
import { cmf, linearToSrgb, xyzToRgb } from '@lib/gfx/color';

/** 波長 [nm] の線形 sRGB（負の成分は 0） */
export function spec(l: number): [number, number, number] {
  const [r, g, b] = xyzToRgb(cmf(l));
  return [Math.max(0, r), Math.max(0, g), Math.max(0, b)];
}
/** 400〜700 nm で平均した色（白色光の重みの分母） */
export const MEAN: readonly number[] = (() => {
  const m = [0, 0, 0];
  for (let l = 400; l <= 700; l++) {
    const c = spec(l);
    for (let k = 0; k < 3; k++) m[k] += c[k] / 301;
  }
  return m;
})();
/** 単色の色（いちばん強い成分を 1） */
export function mono(l: number): [number, number, number] {
  const c = spec(l),
    m = Math.max(...c);
  return [c[0] / m, c[1] / m, c[2] / m];
}
/** 光線の色の重み。白色光は平均が各成分 1、単色は mono */
const WT = new Map<number, readonly number[]>();
export function weight(l: number, white: boolean): readonly number[] {
  if (!white) return mono(l);
  const k = Math.round(l * 4);
  let w = WT.get(k);
  if (!w) {
    const c = spec(k / 4);
    w = [c[0] / MEAN[0], c[1] / MEAN[1], c[2] / MEAN[2]];
    WT.set(k, w);
  }
  return w;
}
/** 線形の値を sRGB の 0〜1 に */
export function enc(v: number): number {
  const x = Math.min(1, Math.max(0, v));
  return linearToSrgb(x);
}
/** 単色の CSS の色 */
export function cssOf(l: number): string {
  return `rgb(${mono(l)
    .map((v) => Math.round(enc(v) * 255))
    .join(',')})`;
}
/** トーンマップ 1 − exp(−v) と sRGB の符号化をまとめた表（v は 1/256 刻み、0〜8） */
export const LUT: Uint8ClampedArray = (() => {
  const t = new Uint8ClampedArray(2048);
  for (let i = 0; i < 2048; i++) t[i] = Math.round(enc(1 - Math.exp(-i / 256)) * 255);
  return t;
})();
