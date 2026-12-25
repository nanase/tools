/**
 * 波長ごとの光の値と色（DOM に依存しない）。値は波長 12 本ぶんで、大気の外の太陽の光を 1 とした比で持つ
 */
import { cmf, xyzToRgb } from '@lib/gfx/color';
import { LAM } from './grid';

export const N = LAM.length;
export type Spec = Float64Array;
/** 波長ごとに求めた値の並び */
export const spec = (f: (l: number, i: number) => number): Spec => Float64Array.from(LAM, f);

/** 大気の外の太陽の光 [W/m²/nm]（360〜830 nm、10 nm ごとの平均。ASTM G173 の ETR） */
const SUN = [
  1.118, 1.143, 1.012, 1.147, 1.728, 1.731, 1.689, 1.613, 1.912, 2.035, 2.02, 2.022, 1.934, 1.958, 1.917, 1.83, 1.869,
  1.893, 1.851, 1.85, 1.834, 1.835, 1.815, 1.782, 1.753, 1.697, 1.682, 1.647, 1.605, 1.521, 1.556, 1.511, 1.474, 1.448,
  1.41, 1.368, 1.342,
];
export const bin = (t: readonly number[], l: number): number => {
  const x = Math.min(t.length - 1.001, Math.max(0, (l - 365) / 10)),
    i = Math.floor(x);
  return t[i] + (t[i + 1] - t[i]) * (x - i);
};
export const sunAt = (l: number): number => bin(SUN, l);

/**
 * 波長 12 本の値（大気の外の太陽の光を 1 とした比）から線形 sRGB にする重み。値を波長の間で直線につなぎ、太陽の光と等色関数を掛けて積分する。
 * 大気の外の太陽の光が (1, 1, 1) の白になるように合わせる（カメラのホワイトバランスと同じ）
 */
export const W_RGB: readonly (readonly [number, number, number])[] = (() => {
  const w = LAM.map(() => [0, 0, 0]);
  let y = 0;
  for (let l = 380; l <= 720; l++) {
    const x = Math.min(N - 1, Math.max(0, (l - LAM[0]) / 25)),
      i = Math.min(N - 2, Math.floor(x)),
      f = x - i,
      c = cmf(l),
      s = sunAt(l);
    y += c[1] * s;
    for (let k = 0; k < 3; k++) {
      w[i][k] += c[k] * s * (1 - f);
      w[i + 1][k] += c[k] * s * f;
    }
  }
  const q = w.map((c) => xyzToRgb([c[0] / y, c[1] / y, c[2] / y])),
    g = [0, 1, 2].map((k) => q.reduce((a, c) => a + c[k], 0));
  return q.map((c) => [c[0] / g[0], c[1] / g[1], c[2] / g[2]] as [number, number, number]);
})();
export function toRgb(s: ArrayLike<number>): [number, number, number] {
  let r = 0,
    g = 0,
    b = 0;
  for (let i = 0; i < N; i++) {
    const w = W_RGB[i],
      v = s[i];
    r += w[0] * v;
    g += w[1] * v;
    b += w[2] * v;
  }
  return [r, g, b];
}
export const lum = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** 写真らしい明暗の差（1 なら差を付けない） */
export const GAMMA = 1.25;
/** 色の分からない桿体だけで見ている度合い。y は明るさ [cd/m²]（Hunt 1995） */
export const rods = (y: number): number => 0.04 / (0.04 + y);
/** 桿体で見た光の色（Krawczyk 2007） */
export const ROD_RGB = [1.05, 0.97, 1.27] as const;
/** 露出を掛けた線形の色 → 画面の色（0〜255）。明るすぎる所は色あいを保ちながら白へ寄せる。シェーダの tone と同じ式。 eye は、目で見た色にするときの cd/m² への倍率 */
export function tone(c: readonly number[], ev: number, eye = 0): [number, number, number] {
  const y = Math.max(1e-12, lum(c)),
    m = Math.min(c[0], c[1], c[2]),
    k = m < 0 ? y / (y - m) : 1,
    /* 暗い所を見る目は、色が分からなくなる */
    d = eye ? rods(y * eye) : 0;
  const q = [0, 1, 2].map((i) => Math.max(0, (y + (c[i] - y) * k) * (1 - d) + ROD_RGB[i] * y * d) * ev),
    top = Math.max(q[0], q[1], q[2], 1e-12),
    t = 1 - Math.exp(-(top ** GAMMA)),
    w = 0.55 * (1 - Math.exp(-0.22 * Math.max(0, top - 1.2)));
  return [0, 1, 2].map((i) => {
    const a = (q[i] / top) * t,
      v = 0.15 * (1 - Math.exp(-(q[i] ** GAMMA))) + 0.85 * (a + (t - a) * w);
    return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
  }) as [number, number, number];
}
export const css = (c: readonly number[]): string => `rgb(${c.join(' ')})`;
/** 明るさをそろえた色。いちばん強い成分を v にする */
export function hue(s: ArrayLike<number>, v = 1): string {
  const c = toRgb(s),
    m = Math.max(c[0], c[1], c[2], 1e-12);
  return css(
    c.map((x) => {
      const q = Math.max(0, x / m) * v;
      return Math.round(255 * (q <= 0.0031308 ? 12.92 * q : 1.055 * q ** (1 / 2.4) - 0.055));
    }),
  );
}
