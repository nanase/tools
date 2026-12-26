import { cmf, xyzToRgb } from '@lib/gfx/color';

/**
 * ジョーンズベクトルとジョーンズ行列。向きは横を 0、反時計回りを正とする [rad]。
 * 行列は [a.re, a.im, b.re, b.im, c.re, c.im, d.re, d.im]（a b / c d）
 */
export type M = readonly number[];
/** 横の振動 [re, im] と縦の振動 [re, im] */
export type E = readonly [number, number, number, number];

export const polarizer = (t: number): M => {
  const c = Math.cos(t);
  const s = Math.sin(t);
  return [c * c, 0, c * s, 0, c * s, 0, s * s, 0];
};
/** 遅い軸の向き t・位相差 g の板 */
export const retarder = (t: number, g: number): M => {
  const c = Math.cos(g / 2);
  const s = -Math.sin(g / 2);
  const x = Math.cos(2 * t);
  const y = Math.sin(2 * t);
  return [c, s * x, 0, s * y, 0, s * y, c, -s * x];
};
export const apply = (m: M, e: E): E => [
  m[0] * e[0] - m[1] * e[1] + m[2] * e[2] - m[3] * e[3],
  m[0] * e[1] + m[1] * e[0] + m[2] * e[3] + m[3] * e[2],
  m[4] * e[0] - m[5] * e[1] + m[6] * e[2] - m[7] * e[3],
  m[4] * e[1] + m[5] * e[0] + m[6] * e[3] + m[7] * e[2],
];
export const power = (e: E): number => e[0] ** 2 + e[1] ** 2 + e[2] ** 2 + e[3] ** 2;
/** 横と縦の振動の時刻がそろい、線の上を往復する光か */
export const isLinear = (e: E): boolean => Math.abs(e[0] * e[3] - e[1] * e[2]) < 0.03 * Math.max(power(e), 0.001);
/** 線の上を往復する光の、[横, 縦] の振れ幅。符号は傾きの向きを表す */
export const swing = (e: E): [number, number] => [
  Math.hypot(e[0], e[1]) * (e[0] * e[2] + e[1] * e[3] < 0 ? -1 : 1),
  Math.hypot(e[2], e[3]),
];

/* ---------- ねじれた液晶（TN 方式） ---------- */
/** 液晶の層の厚さ × 複屈折 [nm]。550 nm の振動の向きがちょうど 90° 回る条件 √3/2 × 550 */
export const TN_DN = (Math.sqrt(3) / 2) * 550;
/** 液晶の屈折率。分子の軸に直角な振動と、平行な振動 */
const NO = 1.52;
const NE = 1.62;
/** 計算で分ける層の数 */
export const TN_LAYERS = 40;
/** 深さ z（0〜1）の分子が立ち上がる角度 [rad]。lift は電圧の強さ 0〜1 で、強いほど壁ぎわの分子まで立つ */
export const tiltAt = (z: number, lift: number): number =>
  lift * (Math.PI / 2) * Math.min(1, Math.sin(Math.PI * z) ** (1.2 - 0.9 * lift));
/** 入口の分子は横、出口の分子は縦を向く層。薄い層に分けた行列を、光が通る順に返す */
export function twisted(lift: number, nm: number): M[] {
  return Array.from({ length: TN_LAYERS }, (_, i) => {
    const z = (i + 0.5) / TN_LAYERS;
    const up = tiltAt(z, lift);
    const ne = 1 / Math.sqrt(Math.cos(up) ** 2 / NE ** 2 + Math.sin(up) ** 2 / NO ** 2);
    return retarder((z * Math.PI) / 2, (2 * Math.PI * TN_DN * (ne - NO)) / (NE - NO) / TN_LAYERS / nm);
  });
}

/* ---------- 白い光 ---------- */
/** 計算する波長 [nm] */
export const WL: readonly number[] = Array.from({ length: 16 }, (_, i) => 405 + i * 19);
/** 波長ごとの RGB の重み。白い光が白になるように、色ごとの和を 1 にする */
export const WT: readonly (readonly [number, number, number])[] = (() => {
  const w = WL.map((l) => xyzToRgb(cmf(l)));
  const [r, g, b] = [0, 1, 2].map((k) => w.reduce((a, c) => a + c[k], 0));
  return w.map((c) => [c[0] / r, c[1] / g, c[2] / b] as const);
})();
/** 波長ごとの明るさの重み。和は 1 */
export const LUM: readonly number[] = (() => {
  const y = WL.map((l) => cmf(l)[1]);
  const s = y.reduce((a, b) => a + b, 0);
  return y.map((v) => v / s);
})();
