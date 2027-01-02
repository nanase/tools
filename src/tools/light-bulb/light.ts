/** フィラメントの温度から、光の強さ・色・可視光の割合を求める */
import { cmf, linearToSrgb, xyzToRgb } from '@lib/gfx/color';
import { emissivityAt, lut } from './tungsten';

export type RGB = [number, number, number];

/** 黒体の放射（プランクの式）[W/m³] */
export function planck(nm: number, T: number): number {
  const l = nm * 1e-9;
  return 3.741772e-16 / l ** 5 / Math.expm1(1.438777e-2 / (l * T));
}
/** タングステンの表面 1 m² から波長 1 nm あたりに出る光 [W] */
export const emission = (nm: number, T: number): number => emissivityAt(nm) * planck(nm, T) * 1e-9;

/** 可視光とみなす波長の範囲 [nm] */
export const VISIBLE = [400, 700] as const;

interface Shine {
  /** 輝度 1 の線形 sRGB */
  rgb: RGB;
  /** 1 m² あたりの光束 [lm] */
  lm: number;
  /** 放射するエネルギーのうち、可視光の割合 */
  vis: number;
}
export function shine(T: number): Shine {
  let [X, Y, Z, v] = [0, 0, 0, 0];
  for (let nm = 380; nm <= 780; nm += 5) {
    const w = emission(nm, T) * 5;
    const c = cmf(nm);
    X += w * c[0];
    Y += w * c[1];
    Z += w * c[2];
    if (nm >= VISIBLE[0] && nm <= VISIBLE[1]) v += w;
  }
  let all = 0;
  for (let nm = 300; nm < 30000; nm *= 1.02) all += emission(nm * 1.01, T) * nm * 0.02;
  const rgb: RGB = Y > 0 ? (xyzToRgb([X / Y, 1, Z / Y]).map((q) => Math.max(0, q)) as RGB) : [1, 0, 0];
  return { rgb, lm: 683 * Y, vis: v / all };
}

const STEP = 50;
const SHINE = Array.from({ length: 84 }, (_, i) => shine(Math.max(400, i * STEP)));
/** 50 K ごとに求めた値の間を結ぶ。log なら対数で結ぶ */
function pick(f: (s: Shine) => number, log = false): (T: number) => number {
  return lut((T) => {
    const u = Math.min(SHINE.length - 2, T / STEP);
    const i = Math.floor(u);
    const [a, b] = [f(SHINE[i]), f(SHINE[i + 1])];
    if (!log) return a + (b - a) * (u - i);
    const [p, q] = [Math.log(a + 1e-300), Math.log(b + 1e-300)];
    return Math.exp(p + (q - p) * (u - i));
  });
}
/** 表面 1 m² あたりの光束 [lm] */
export const lumen = pick((s) => s.lm, true);
/** 放射するエネルギーのうち、可視光の割合 */
export const visible = pick((s) => s.vis);
const channel = [0, 1, 2].map((k) => pick((s) => s.rgb[k]));
/** 光の色。輝度 1 の線形 sRGB */
export const tint = (T: number): RGB => [channel[0](T), channel[1](T), channel[2](T)];

/** これより低い温度では、光が見えないとして描く [K] */
const DARK = 750;
/** 図の上の明るさ。実際の輝度の比は暗い赤と白に近い色で百万倍を超えるので、k 乗して差を縮める */
export const glow = (T: number, k: number): number =>
  T < DARK ? 0 : (lumen(T) / lumen(2772)) ** k * Math.min(1, (T - DARK) / 150);
/** 光る面の、画面での線形の色。明るいほど白に近づける */
export function hot(T: number, k = 0.36, gain = 2.2): RGB {
  const q = glow(T, k) * gain;
  return tint(T).map((v) => 1 - Math.exp(-v * q)) as RGB;
}
/** 線形の色を CSS の色にする */
export const css = (c: readonly number[]): string =>
  `rgb(${c.map((v) => Math.round(255 * linearToSrgb(Math.min(1, Math.max(0, v))))).join(' ')})`;
