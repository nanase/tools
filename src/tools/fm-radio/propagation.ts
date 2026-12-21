/** 電波の伝わり方の式。電界強度は dBµV/m、距離と高さは m、周波数は MHz */
import { TAU } from './dsp';
import type { Path } from './link';

/** 光の速さ [m/µs]。波長 [m] は C / 周波数 [MHz] */
export const C = 299.792458;

/** 自由空間の電界強度。erp は半波長ダイポール基準の実効放射電力 [W] */
export const freeSpace = (erp: number, d: number): number =>
  106.92 + 10 * Math.log10(erp / 1000) - 20 * Math.log10(Math.max(d, 1) / 1000);

/** 球面大地の回折の、高さによる利得 [dB]（ITU-R P.526）。ae は等価地球半径 [km] */
function heightGain(f: number, ae: number, h: number): number {
  const b = 9.575e-3 * f ** (2 / 3) * ae ** (-1 / 3) * h;
  return b > 2 ? 17.6 * Math.sqrt(b - 1.1) - 5 * Math.log10(b - 1.1) - 8 : 20 * Math.log10(b + 0.1 * b ** 3);
}

/** 見通せる距離 [km]（等価地球半径 8500 km） */
export const horizonKm = (h1: number, h2: number): number => 4.12 * (Math.sqrt(h1) + Math.sqrt(h2));

/**
 * 自由空間からの増減 [dB]（0 以下）。見通しの半分までは大地の反射との 2 波、見通しの外は球面大地の回折（ITU-R P.526）で、
 * 間は直線でつなぐ。h1・h2 は海抜
 */
export function groundLoss(f: number, d: number, h1m: number, h2m: number): number {
  const h1 = Math.max(h1m, 1),
    h2 = Math.max(h2m, 1),
    lam = C / f,
    a = (TAU * 2 * h1 * h2) / (lam * d),
    two = Math.min(0, a > Math.PI ? 0 : 20 * Math.log10(Math.max(1e-6, 2 * Math.sin(a / 2)))),
    km = d / 1000,
    horizon = horizonKm(h1, h2);
  if (km <= horizon * 0.5) return two;
  const ae = 8500,
    x = 2.188 * Math.cbrt(f) * ae ** (-2 / 3) * km,
    fx = x >= 1.6 ? 11 + 10 * Math.log10(x) - 17.6 * x : -20 * Math.log10(Math.max(x, 1e-6)) - 5.6488 * x ** 1.425,
    sphere = Math.min(0, fx + heightGain(f, ae, h1) + heightGain(f, ae, h2));
  if (km >= horizon) return Math.min(two, sphere);
  const t = (km / horizon - 0.5) * 2;
  return two + (Math.min(two, sphere) - two) * t;
}

/** ナイフエッジ回折の損失 [dB]（ITU-R P.526）。h は見通し線から頂までの高さ（下なら負）、d1・d2 は頂までの距離 */
export function knifeEdge(f: number, h: number, d1: number, d2: number): number {
  const v = h * Math.sqrt((2 / (C / f)) * (1 / d1 + 1 / d2));
  return v <= -0.78 ? 0 : 6.9 + 20 * Math.log10(Math.sqrt((v - 0.1) ** 2 + 1) + v - 0.1);
}

/** 受信する場所の雑音の区分 */
export type AreaKind = 'city' | 'resid' | 'rural' | 'quiet';
/** 人工雑音の係数 [c, d]。雑音指数は c − d·log10(f) [dB]（ITU-R P.372） */
const MAN_MADE: Record<AreaKind, readonly [number, number]> = {
  city: [76.8, 27.7],
  resid: [72.5, 27.7],
  rural: [67.2, 27.7],
  quiet: [53.6, 28.6],
};
export const manMade = (area: AreaKind, f: number): number => MAN_MADE[area][0] - MAN_MADE[area][1] * Math.log10(f);

/** 受信機の雑音指数 [dB] */
const NOISE_FIGURE = 8;
/**
 * 電界強度 E と、アンテナの利得 gd [dBd] から、200 kHz の帯域の CNR [dB] を求める。
 * 利得が負のアンテナは、外から来る雑音も同じだけ弱く受ける
 */
export function cnrOf(E: number, gd: number, f: number, area: AreaKind): number {
  const dbm = E + gd + 2.15 - 20 * Math.log10(f) - 77.2,
    fa = manMade(area, f) + Math.min(0, gd),
    noise = -174 + 53 + 10 * Math.log10(10 ** (fa / 10) + 10 ** (NOISE_FIGURE / 10));
  return dbm - noise;
}

/**
 * 八木アンテナの指向性 [dB]。正面が 0、deg は正面からの角、n は素子数（2〜8）。
 * 3 dB 落ちる幅は、目安に合わせて 3 素子で 60°、8 素子で 42° とする
 */
function yagi(deg: number, n: number): number {
  const width = 70.8 - 3.6 * n,
    front = 6 + 2.2 * n,
    x = Math.abs(((deg + 540) % 360) - 180);
  return -Math.min(front, 12 * (x / width) ** 2);
}
/** 八木アンテナの利得 [dBd] の概数 */
const yagiGain = (n: number) => 1.0 + 1.35 * n;

export type AntennaKey = 'cord' | 'rod' | 'dip' | 'y3' | 'y8';
export interface Antenna {
  name: string;
  /** 利得 [dBd]（半波長ダイポール比） */
  gain: number;
  /** 向きで受け方が変わる */
  directional: boolean;
  /** 八木の素子の数。ほかは 0 */
  elements: number;
}
export const ANTENNAS: Readonly<Record<AntennaKey, Antenna>> = {
  cord: { name: 'イヤホンのコード', gain: -15, directional: false, elements: 0 },
  rod: { name: 'ロッド', gain: -6, directional: false, elements: 0 },
  dip: { name: 'ダイポール', gain: 0, directional: true, elements: 0 },
  y3: { name: '八木 3 素子', gain: yagiGain(3), directional: true, elements: 3 },
  y8: { name: '八木 8 素子', gain: yagiGain(8), directional: true, elements: 8 },
};

/** 正面から deg 度ずれた方向の、正面と比べた受け方 [dB] */
export function pattern(a: Antenna, deg: number): number {
  if (a.elements) return yagi(deg, a.elements);
  if (!a.directional) return 0;
  return Math.max(-20, 20 * Math.log10(Math.abs(Math.cos((deg * Math.PI) / 180)) + 1e-6));
}

/** dB の並びを、いちばん強いものを 1 とした経路にする */
export function toPaths(list: readonly (Omit<Path, 'a'> & { db: number })[]): Path[] {
  const max = Math.max(...list.map((p) => p.db));
  return list.map(({ db, ...p }) => ({ ...p, a: 10 ** ((db - max) / 20) }));
}
