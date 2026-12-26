/**
 * 惑星の大気（DOM に依存しない）。球の大気を、分子・ちり・オゾンの 3 つの柱で表す。長さは km、係数は 1/km。
 * 値の出どころは SOURCES.md
 */
import AERO from './aerosol.json';
import { NANG } from './grid';
import { bin, type Spec, spec } from './spectrum';

export type Dust = keyof typeof AERO;
export type Planet = 'earth' | 'mars';
export interface Air {
  planet: Planet;
  /** 空気の量（いまの地球 = 1。火星はいまの火星 = 1） */
  air: number;
  /** ちりの光学的深さ（550 nm、真上） */
  tau: number;
  dust: Dust;
  /** オゾンの量 [DU] */
  du: number;
}
/** 惑星の半径・大気の上端 [km]、分子とちりの高さのスケール [km]、太陽の見かけの半径 [rad]、日射の強さ（地球 = 1） */
export const BODY = {
  earth: { R: 6371, top: 100, hr: 8.45, sun: 0.00465, e: 1 },
  mars: { R: 3389.5, top: 100, hr: 11.1, sun: 0.00306, e: 0.431 },
} as const;
/** ちりの高さのスケール [km] */
export const HM: Record<Dust, number> = { haze: 1.2, dust: 2, mars: 11.9 };

/** 分子のレイリー散乱の光学的深さ（海面、Bodhaine ほか 1999 の式 30）。l は nm */
export function tauR(l: number): number {
  const s = (1000 / l) ** 2;
  return (0.002152 * (1.0455996 - 341.29061 * s - 0.9023085 / s)) / (1 + 0.0027059889 * s - 85.968563 / s);
}
const TR = spec((l) => tauR(l));
/** 火星の分子の光学的深さの比（二酸化炭素 610 Pa。550 nm で約 0.0026） */
const MARS_R = 0.0268;
/** オゾンの吸収断面積 [1e-25 m²]（360〜700 nm、10 nm ごとの平均。233 K） */
const O3 = [
  0.0118, 0.0022, 0.0028, 0.0066, 0.0153, 0.0276, 0.0552, 0.0845, 0.158, 0.232, 0.367, 0.492, 0.775, 0.902, 1.48, 1.6,
  2.14, 2.76, 3.09, 3.5, 4.27, 4.67, 4.4, 4.7, 5.02, 4.31, 3.74, 3.22, 2.66, 2.24, 1.85, 1.47, 1.21, 0.942, 0.746,
  0.657, 0.511,
];
/** 1 DU = 2.687e20 個/m² */
const TO = spec((l) => bin(O3, l) * 1e-25 * 2.687e20);
/** 地面の反射率（波長ごと） */
export const ALB: Record<Planet, Spec> = {
  earth: spec(() => 0.1),
  mars: spec((l) => 0.07 + 0.2 / (1 + Math.exp(-(l - 575) / 28))),
};

/* ---- 柱の量の表（分子・ちり・オゾン）。u は太陽などへの向き、v は高さ ---- */
export const TU = 256,
  TV = 48;
export interface Cols {
  R: number;
  top: number;
  H: number;
  hr: number;
  hm: number;
  t: Float32Array;
}
/** オゾンの高さの分布（10〜40 km の三角形。最大 25 km）。積分が 1 になる濃さ [1/km] */
export const o3d = (h: number): number => Math.max(0, 1 - Math.abs(h - 25) / 15) / 15;
const cache = new Map<string, Cols>();
export function columns(p: Planet, d: Dust): Cols {
  const key = p + d,
    hit = cache.get(key);
  if (hit) return hit;
  const { R, top, hr } = BODY[p],
    hm = HM[d],
    H = Math.sqrt((R + top) ** 2 - R * R),
    t = new Float32Array(TU * TV * 4),
    oz = p === 'earth' ? 1 : 0,
    n = 60;
  for (let j = 0; j < TV; j++) {
    const rho = (j / (TV - 1)) * H,
      r = Math.sqrt(rho * rho + R * R),
      a = R + top - r;
    for (let i = 0; i < TU; i++) {
      const D = a + (rho + H - a) * (i / (TU - 1)),
        mu = D < 1e-6 ? 1 : Math.max(-1, Math.min(1, (H * H - rho * rho - D * D) / (2 * r * D)));
      let cr = 0,
        cm = 0,
        co = 0;
      for (let k = 0; k < n; k++) {
        const u0 = k / n,
          u1 = (k + 1) / n,
          s0 = D * u0 * u0,
          s1 = D * u1 * u1,
          s = (s0 + s1) / 2,
          h = Math.max(0, Math.sqrt(r * r + s * s + 2 * r * mu * s) - R),
          w = s1 - s0;
        cr += (Math.exp(-h / hr) / hr) * w;
        cm += (Math.exp(-h / hm) / hm) * w;
        co += oz * o3d(h) * w;
      }
      const q = 4 * (j * TU + i);
      t[q] = cr;
      t[q + 1] = cm;
      t[q + 2] = co;
    }
  }
  const c = { R, top, H, hr, hm, t };
  cache.set(key, c);
  return c;
}
const COL = new Float64Array(4);
/** 太陽の見える割合。地平線をはさむ太陽の直径の幅でなめらかに変える */
const vis = (c: Cols, r: number, mu: number): number => {
  const x = Math.min(1, Math.max(0, (mu + Math.sqrt(Math.max(0, 1 - (c.R / r) ** 2)) + 0.005) / 0.01));
  return x * x * (3 - 2 * x);
};
/** 半径 r の点から向き mu（鉛直との余弦）に大気の外まで通る量。[分子, ちり, オゾン, 太陽の見える割合]（量は真上 = 1）。隠れる向きは null */
export function column(c: Cols, r: number, mu: number, out = COL): Float64Array | null {
  const f0 = vis(c, r, mu);
  if (!f0) return null;
  mu = Math.max(mu, -Math.sqrt(Math.max(0, 1 - (c.R / r) ** 2)));
  out[3] = f0;
  const rho = Math.sqrt(Math.max(0, r * r - c.R * c.R)),
    Rt = c.R + c.top,
    d = Math.max(0, -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + Rt * Rt))),
    a = Rt - r,
    x = Math.min(1, Math.max(0, (d - a) / (rho + c.H - a))) * (TU - 1),
    y = Math.min(1, rho / c.H) * (TV - 1),
    i = Math.min(TU - 2, Math.floor(x)),
    j = Math.min(TV - 2, Math.floor(y)),
    f = x - i,
    g = y - j,
    t = c.t;
  for (let k = 0; k < 3; k++) {
    const q = 4 * (j * TU + i) + k,
      b = q + 4 * TU;
    out[k] = (t[q] * (1 - f) + t[q + 4] * f) * (1 - g) + (t[b] * (1 - f) + t[b + 4] * f) * g;
  }
  return out;
}

/** 波長ごとの光学的深さ（真上）と、ちりの散乱の割合・位相関数 */
export interface Opt {
  a: Air;
  c: Cols;
  r: Spec;
  m: Spec;
  w: Spec;
  o: Spec;
  /** 前方への散乱を除いた、ちりの減り方と散乱（光学的深さ） */
  mx: Spec;
  mq: Spec;
  ph: number[][];
  alb: Spec;
}
export function optics(a: Air): Opt {
  const A = AERO[a.dust],
    k = a.planet === 'mars' ? MARS_R : 1;
  return {
    a,
    c: columns(a.planet, a.dust),
    r: spec((_, i) => TR[i] * k * a.air),
    m: spec((_, i) => A.ext[i] * a.tau),
    w: spec((_, i) => A.w[i]),
    o: spec((_, i) => (a.planet === 'mars' ? 0 : TO[i] * a.du)),
    mx: spec((_, i) => A.ext[i] * a.tau * (1 - A.w[i] * A.g[i] ** 2)),
    mq: spec((_, i) => A.ext[i] * a.tau * A.w[i] * (1 - A.g[i] ** 2)),
    ph: A.p,
    alb: ALB[a.planet],
  };
}
/** 残る割合（前方への散乱を除いた減り方） */
export const trans = (o: Opt, c: ArrayLike<number>, i: number): number =>
  Math.exp(-(o.r[i] * c[0] + o.mx[i] * c[1] + o.o[i] * c[2]));
/** まっすぐ進む光だけの残る割合 */
export const straight = (o: Opt, c: ArrayLike<number>, i: number): number =>
  Math.exp(-(o.r[i] * c[0] + o.m[i] * c[1] + o.o[i] * c[2]));
export const phaseR = (mu: number): number => (3 / (16 * Math.PI)) * (1 + mu * mu);
/** ちりの位相関数（波長 i） */
export function phaseM(o: Opt, i: number, mu: number): number {
  const x = Math.sqrt(Math.acos(Math.min(1, Math.max(-1, mu))) / Math.PI) * (NANG - 1),
    j = Math.min(NANG - 2, Math.floor(x)),
    f = x - j;
  return Math.exp(Math.log(o.ph[i][j]) * (1 - f) + Math.log(o.ph[i][j + 1]) * f);
}

/** 球の大気の中の道のり: 半径 r・向き mu から、大気の外か地面まで [km] */
export function reach(c: Cols, r: number, mu: number): { d: number; ground: boolean } {
  const g = r * r * (mu * mu - 1) + c.R * c.R;
  if (mu < 0 && g >= 0) return { d: Math.max(0, -r * mu - Math.sqrt(g)), ground: true };
  return {
    d: Math.max(0, -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + (c.R + c.top) ** 2))),
    ground: false,
  };
}
