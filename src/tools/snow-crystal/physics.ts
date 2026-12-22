/**
 * 氷と水蒸気の物性と、結晶の面の育ちやすさ。温度は °C、過飽和度は氷の飽和を 0 とした割合で扱う。
 * 面の育ちやすさは Libbrecht (2023) の M1 モデルの σ0(T) に、このツールで決めた倍率（fitBasal・fitPrism）を掛ける
 */
import { clamp } from '@lib/num/clamp';

/** 扱う温度 [°C] と、余分な水蒸気 [g/m³] の範囲 */
export const T_MIN = -35;
export const T_MAX = -1;
export const G_MIN = 0.01;
export const G_MAX = 0.3;
/** 格子の間隔 [µm] */
export const CELL_UM = 14;

/** 水蒸気の気体定数 [J/(kg K)]・ボルツマン定数 [J/K]・氷の中の分子の数 [1/m³] */
const R_VAPOR = 461.5;
const BOLTZMANN = 1.380649e-23;
const ICE_MOLECULES = (917 / 18.015) * 6.022e26;
const ZERO_C = 273.15;

/** 水の飽和水蒸気圧 [hPa]（WMO の式。氷点下では過冷却の水） */
export const waterPressure = (t: number): number => 6.112 * Math.exp((17.62 * t) / (243.12 + t));
/** 氷の飽和水蒸気圧 [hPa]（WMO の式） */
export const icePressure = (t: number): number => 6.112 * Math.exp((22.46 * t) / (272.62 + t));
/** 水が飽和した空気の、氷に対する過飽和度 */
export const waterExcess = (t: number): number => waterPressure(t) / icePressure(t) - 1;
/** 氷が飽和した空気の水蒸気の密度 [g/m³] */
export const iceDensity = (t: number): number => ((icePressure(t) * 100) / (R_VAPOR * (ZERO_C + t))) * 1000;
/** 水が飽和した空気の、余分な水蒸気 [g/m³] */
export const saturatedExcess = (t: number): number => iceDensity(t) * waterExcess(t);
/** 余分な水蒸気 g [g/m³] を、水に対する相対湿度 [%] に直す */
export const humidity = (t: number, g: number): number => ((1 + g / iceDensity(t)) / (1 + waterExcess(t))) * 100;
/** 氷が飽和した空気の分子の数と、氷の中の分子の数の比 */
export const vaporRatio = (t: number): number => (icePressure(t) * 100) / (BOLTZMANN * (ZERO_C + t)) / ICE_MOLECULES;

const lg = Math.log10;
/** 対数の軸の上で c を中心にした山 */
const bell = (u: number, c: number, w: number): number => Math.exp(-((lg(u) - lg(c)) ** 2) / w);
const smooth = (a: number, b: number, x: number): number => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

/** 論文の σ0(T)（底面）。u は氷点下の度数 */
export const sigmaBasal = (u: number): number => ((0.02 * u ** 1.75 + 0.3) * (1 - 0.87 * bell(u, 4.5, 0.07))) / 100;
/** 論文の σ0(T)（柱の側面）。u は氷点下の度数 */
export const sigmaPrism = (u: number): number =>
  ((0.015 * u * u + 0.02 * u ** 0.6) * (1 - 0.95 * bell(u, 14.4, 0.06))) / 100;

/** 観測された形に合わせる倍率（このツールで決めた値） */
const fitBasal = (u: number): number =>
  (4 - 3.2 * bell(u, 5.6, 0.02) - 3.2 * bell(u, 14.8, 0.008)) * (1 - 0.62 * smooth(24, 31, u));
const fitPrism = (u: number): number =>
  (2 + 2 * bell(u, 5.6, 0.02) - 1.1 * bell(u, 14.6, 0.006)) * (1 + 0.8 * smooth(24, 31, u));

/** 温度 t [°C] で計算に使う σ0。面の過飽和度がこれより低いと、その面はほとんど育たない */
export function barriers(t: number): { basal: number; prism: number } {
  const u = clamp(-t, 0.5, 40);
  return { basal: sigmaBasal(u) * fitBasal(u), prism: sigmaPrism(u) * fitPrism(u) };
}
