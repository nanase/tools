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

/** 等価地球半径 [km]（標準大気で実際の 4/3 倍） */
const AE = 8500;
/** 地表の電波屈折率 N0 [N 単位]。日本の平均の概数 */
const N0 = 325;
/** 海抜 h [m] のアンテナから見た、水平線の俯角 [mrad] */
const dip = (h: number) => 1000 * Math.sqrt((2 * h) / (AE * 1000));

/** 見通せる距離 [km]（等価地球半径 8500 km）。h1・h2 は海抜 [m] */
export const horizonKm = (h1: number, h2: number): number => (AE * (dip(h1) + dip(h2))) / 1000;

/**
 * 対流圏散乱の、自由空間からの増減 [dB]（ITU-R P.452-17 の時間率 50 % の式）。km は距離、theta は角距離 [mrad]。
 * アンテナの利得による結合損失 Lc（0.05 dB ほど）と大気の吸収 Ag は、80 MHz では小さいので入れない
 */
export function scatter(f: number, km: number, theta: number): number {
  const ghz = f / 1000,
    lf = 25 * Math.log10(ghz) - 2.5 * Math.log10(ghz / 2) ** 2,
    loss = 190 + lf + 20 * Math.log10(km) + 0.573 * theta - 0.15 * N0,
    free = 32.45 + 20 * Math.log10(f) + 20 * Math.log10(km);
  return Math.min(0, free - loss);
}
/**
 * 低いアンテナで散乱の電波が弱まる量 [dB]（0 以下）。P.452 は高いアンテナを前提にするので、
 * ITU-R P.1546 の受信の高さの補正（高さ 10 m を基準に Kh2·log10(h/10)、Kh2 = 3.2 + 6.2·log10 f）を両端に使う
 */
const lowAntenna = (f: number, h: number): number => (h >= 10 ? 0 : (3.2 + 6.2 * Math.log10(f)) * Math.log10(h / 10));
/**
 * 見通しの限界から先で、散乱の分を式の値へ近づける速さ [dB/mrad]。散乱の式は角距離 1 mrad ごとに 0.573 dB 弱まるので、
 * それより遅くして、自由空間からの差が遠いほど縮むことのないようにする
 */
const SCATTER_SLOPE = 0.5;

/** 大地に沿って届く分。見通しの半分までは大地の反射との 2 波、見通しの外は球面大地の回折（ITU-R P.526）で、間は直線でつなぐ */
function alongGround(f: number, d: number, h1: number, h2: number): number {
  const a = (TAU * 2 * h1 * h2) / ((C / f) * d),
    two = Math.min(0, a > Math.PI ? 0 : 20 * Math.log10(Math.max(1e-6, 2 * Math.sin(a / 2)))),
    km = d / 1000,
    horizon = horizonKm(h1, h2);
  if (km <= horizon * 0.5) return two;
  const x = 2.188 * Math.cbrt(f) * AE ** (-2 / 3) * km,
    fx = x >= 1.6 ? 11 + 10 * Math.log10(x) - 17.6 * x : -20 * Math.log10(Math.max(x, 1e-6)) - 5.6488 * x ** 1.425,
    sphere = Math.min(two, fx + heightGain(f, AE, h1) + heightGain(f, AE, h2));
  return km >= horizon ? sphere : two + (sphere - two) * (km / horizon - 0.5) * 2;
}

/**
 * 自由空間からの増減 [dB]（0 以下）。h1・h2 は海抜。見通せる所は大地に沿って届く分だけ。
 * 見通しの外は、大地に沿って届く分と対流圏散乱の強いほう。散乱の分は、見通しの限界では大地に沿って届く分より強く出るので、
 * 限界では同じ強さから始め、角距離 1 mrad ごとに SCATTER_SLOPE ずつ式の値へ近づける。限界で段ができないようにするため
 */
export function groundLoss(f: number, d: number, h1m: number, h2m: number): number {
  const h1 = Math.max(h1m, 1),
    h2 = Math.max(h2m, 1),
    km = Math.max(d, 1) / 1000,
    ground = alongGround(f, d, h1, h2),
    theta = (1000 * km) / AE - dip(h1) - dip(h2);
  if (theta <= 0) return ground;
  const low = lowAntenna(f, h1) + lowAntenna(f, h2),
    edge = horizonKm(h1, h2),
    /* 見通しの限界（角距離が 0 になる距離）での、2 つの分の差 */
    gap = Math.max(0, scatter(f, edge, 0) + low - alongGround(f, edge * 1000, h1, h2)),
    sc = scatter(f, km, theta) + low - Math.max(0, gap - SCATTER_SLOPE * theta);
  return Math.max(ground, sc);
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
