/** 断面の図の色: 岩・核・マントル・空・圧力・温度。テーマに依らず同じ色で描く */
import type { BodyKey, TargetKey } from './model';
import { WAVE_DECADES, WAVE_LO } from './sim-wave';

export type RGB = readonly [number, number, number];

const PALS: Record<TargetKey, readonly RGB[]> = {
  rock: [
    [172, 148, 112],
    [140, 120, 94],
    [192, 166, 124],
    [120, 104, 86],
    [160, 136, 102],
    [182, 156, 118],
  ],
  sand: [
    [222, 198, 150],
    [204, 180, 132],
    [232, 210, 164],
    [192, 168, 122],
    [214, 190, 142],
    [226, 202, 156],
  ],
  water: [
    [28, 92, 150],
    [24, 82, 136],
    [34, 104, 164],
    [22, 76, 128],
    [28, 90, 146],
    [32, 98, 156],
  ],
};
export const IMPACTOR: RGB = [255, 84, 56];
export const SKY: Record<BodyKey, RGB> = {
  earth: [66, 104, 152],
  moon: [6, 7, 11],
  mars: [132, 92, 68],
  venus: [160, 126, 66],
};
export const SPACE: RGB = [6, 7, 11];
/** 地殻の下の色（マントルの上と下、核）と、核の始まる深さ（半径に対する割合）。計算は一様な密度で解き、色だけ変える */
const MANTLE_TOP: RGB = [82, 56, 44];
const MANTLE_BOT: RGB = [128, 72, 44];
const CORE: RGB = [176, 108, 56];
const CORE_DEPTH: Record<BodyKey, number> = { earth: 0.455, moon: 0.8, mars: 0.47, venus: 0.5 };

/**
 * 深さごとの岩の色。o の i 番目から RGB を入れる。band は地層の番号（負ならならした色）、
 * inner は暗くなっていく深さの目安。粒子は初めの深さの色を持ち続けるので、掘り出された所がわかる
 */
export function rockColor(
  o: Float32Array | Uint8ClampedArray,
  i: number,
  d: number,
  band: number,
  shade: number,
  body: BodyKey,
  tgt: TargetKey,
  R: number,
  inner: number,
): void {
  const pal = PALS[tgt],
    dark = (1 - 0.42 * Math.min(1, d / (0.6 * inner))) * shade,
    m = Math.min(1, Math.max(0, d / (0.05 * R))),
    coreD = CORE_DEPTH[body] * R,
    u = Math.min(1, Math.max(0, d / coreD)),
    /* 核の境はなだらかにする */
    cm = Math.max(0, Math.min(1, (d - coreD) / (0.03 * R) + 0.5));
  for (let k = 0; k < 3; k++) {
    const c = band < 0 ? pal.reduce((a, x) => a + x[k], 0) / pal.length : pal[band][k],
      mantle = MANTLE_TOP[k] + (MANTLE_BOT[k] - MANTLE_TOP[k]) * u;
    o[i + k] = c * dark * (1 - m) + (mantle + (CORE[k] - mantle) * cm) * shade * m;
  }
}

/** 温度の色と混ぜる割合（0–255 の値ごと。v 番目の値は 4v から R・G・B・割合） */
export const HEAT = (() => {
  const stops = [
    [800, 150, 30, 10],
    [1500, 255, 110, 20],
    [2500, 255, 190, 70],
    [4300, 255, 245, 210],
  ];
  const lut = new Float32Array(256 * 4);
  for (let v = 0; v < 256; v++) {
    const T = 293 + (v / 255) * 4000;
    let [, r, g, b] = stops[0];
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i],
        c = stops[i + 1];
      if (T >= a[0]) {
        const u = Math.min(1, (T - a[0]) / (c[0] - a[0]));
        r = a[1] + (c[1] - a[1]) * u;
        g = a[2] + (c[2] - a[2]) * u;
        b = a[3] + (c[3] - a[3]) * u;
      }
    }
    const w = Math.max(0, Math.min(1, (T - 800) / 700));
    lut.set([r, g, b, w * w * (3 - 2 * w)], v * 4);
  }
  return lut;
})();

/**
 * 時刻 t で温度の値（0–255）がいくつになるか。大きさ s の岩が放射で冷めるとして
 * T = (T0⁻³ + 3kt)^(−1/3)、k = 6εσ / (ρ c s)
 */
export function coolTable(t: number, s: number): Uint8Array {
  const k = (6 * 0.9 * 5.67e-8) / (2700 * 1000 * s),
    a = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    const T0 = 293 + (v / 255) * 4000,
      T = (T0 ** -3 + 3 * k * t) ** (-1 / 3);
    a[v] = Math.max(0, Math.round(((T - 293) / 4000) * 255));
  }
  return a;
}

/**
 * 温度の値（0–255）ごとの光の強さ。熱い岩は目に見える光を放つ。放射は T⁴ で強くなる（2000 K で 1、4 で頭打ち）。
 * 約 800 K より低いと目に見えない
 */
export const EMIT = (() => {
  const a = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    const T = 293 + (v / 255) * 4000,
      u = Math.max(0, Math.min(1, (T - 700) / 200));
    a[v] = Math.min(4, (T / 2000) ** 4) * u * u * (3 - 2 * u);
  }
  return a;
})();

/** 粒子の圧力の値（0–1、30 MPa から 30 GPa の対数）を、波の圧力の値（0–255）に直す */
export const pressLevel = (pp: number): number => 1 + ((7.48 + 3 * pp - Math.log10(WAVE_LO)) / WAVE_DECADES) * 254;

/** 圧力の値（0–255）ごとの色: 紫 → 青 → 水色 → 白。強さは色で、まわりの波との差は濃さで表す */
export const PRESS = (() => {
  const stops = [
    [2.5, 190, 160, 250],
    [6, 140, 140, 255],
    [7.6, 60, 125, 235],
    [9, 80, 190, 255],
    [10.5, 190, 238, 255],
    [11.7, 255, 255, 255],
  ];
  const lut = new Float32Array(256 * 3);
  for (let v = 0; v < 256; v++) {
    const L = Math.log10(WAVE_LO) + (v / 255) * WAVE_DECADES;
    let k = 0;
    while (k < stops.length - 2 && L > stops[k + 1][0]) k++;
    const a = stops[k],
      b = stops[k + 1],
      u = Math.max(0, Math.min(1, (L - a[0]) / (b[0] - a[0])));
    for (let c = 0; c < 3; c++) lut[v * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * u;
  }
  return lut;
})();

/** 圧力の色を出す下限と不透明度（pp は 30 MPa から 30 GPa の対数で 0–1）。波が通ったあとの小さな揺れは出さない */
const P_MIN = 0.06;
export const pressAlpha = (pp: number): number => {
  const u = Math.min(1, (pp - P_MIN) / 0.1);
  return pp <= P_MIN ? 0 : Math.min(0.95, pp ** 0.8 * 1.15) * u * u * (3 - 2 * u);
};
