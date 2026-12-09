/** 振り子時計の音: 板の振動の型（地板・前板・裏板・底板）と、聞く位置への放射 */

import type { Pt } from './model';

export interface PlateMode {
  f: number;
  m: number;
  n: number;
  Q: number;
}
export const DEG = Math.PI / 180,
  RHO0 = 1.2,
  C0 = 343;
/** 単純支持の長方形板 a×b [m]・厚さ h・ヤング率 E・密度 rho・ポアソン比 nu の型（fmax 未満） */
export function plateModes(
  a: number,
  b: number,
  h: number,
  E: number,
  rho: number,
  nu: number,
  Q: number,
  fmax: number,
  mmax = 8,
): PlateMode[] {
  const k = (Math.PI / 2) * Math.sqrt((E * h * h) / (12 * (1 - nu * nu) * rho)),
    out: PlateMode[] = [];
  for (let m = 1; m <= mmax; m++)
    for (let n = 1; n <= mmax; n++) {
      const f = k * ((m / a) ** 2 + (n / b) ** 2);
      if (f < fmax) out.push({ f, m, n, Q });
    }
  return out.sort((p, q) => p.f - q.f);
}

/* ===== 板 ===== */
export interface Panel {
  a: number;
  b: number;
  /** 面密度 [kg/m²] */
  mu: number;
  eta: number;
  modes: PlateMode[];
  /** 板の一致周波数 [Hz]（参考）・曲げの硬さの相乗平均 */
  fc: number;
  D: number;
}
/** 直交異方性の単純支持の板（木は木目の向き a が E1） */
function panel(
  a: number,
  b: number,
  h: number,
  E1: number,
  E2: number,
  G: number,
  nu12: number,
  rho: number,
  eta: number,
  fmax: number,
): Panel {
  const nu21 = (nu12 * E2) / E1,
    dd = 1 - nu12 * nu21,
    D1 = (E1 * h ** 3) / (12 * dd),
    D2 = (E2 * h ** 3) / (12 * dd),
    H = D1 * nu21 + (2 * G * h ** 3) / 12,
    mu = rho * h,
    modes: PlateMode[] = [];
  for (let m = 1; m <= 40; m++)
    for (let n = 1; n <= 40; n++) {
      const p = m / a,
        q = n / b,
        f = (Math.PI / 2) * Math.sqrt((D1 * p ** 4 + 2 * H * p * p * q * q + D2 * q ** 4) / mu);
      if (f < fmax) modes.push({ f, m, n, Q: 1 / eta });
    }
  modes.sort((p, q) => p.f - q.f);
  return {
    a,
    b,
    mu,
    eta,
    modes,
    fc: ((C0 * C0) / (2 * Math.PI)) * Math.sqrt(mu / Math.sqrt(D1 * D2)),
    D: Math.sqrt(D1 * D2),
  };
}
/** 地板 104×106×2 mm の真鍮。η は真鍮そのもの（約 0.001）に柱・ほぞ・車の分を足して 0.006（前板へ逃げる分は plateLeak） */
const PL = { a: 0.104, b: 0.106, h: 0.002 };
export const PLATE = plateModes(PL.a, PL.b, PL.h, 1.0e11, 8500, 0.34, 1 / 0.006, 16000, 12);
export const PLATE_P: Panel = {
  a: PL.a,
  b: PL.b,
  mu: 8500 * PL.h,
  eta: 0.006,
  modes: PLATE,
  fc: 0,
  D: (1e11 * PL.h ** 3) / (12 * (1 - 0.34 ** 2)),
};
/**
 * 箱の木（マホガニーほど）: E1 11 GPa・E2 1.0 GPa・G 0.75 GPa・密度 600。η は木そのもの（約 0.01）に継ぎ目の分を足して 0.03。
 * 前板 300×220×8 mm（機械をねじで留める）、裏板 300×220×5 mm（ゴングの台を留める）
 */
export const FRONT = panel(0.3, 0.22, 0.008, 11e9, 1.0e9, 0.75e9, 0.4, 600, 0.03, 9000);
export const BACK = panel(0.3, 0.22, 0.005, 11e9, 1.0e9, 0.75e9, 0.4, 600, 0.03, 9000);
/** 底板 300×140×10 mm（機械の下の柱の足が載る）。聞く人からは縁の向こうなので音は 0.5 倍 */
export const BOTTOM = panel(0.3, 0.14, 0.01, 11e9, 1.0e9, 0.75e9, 0.4, 600, 0.03, 9000);
/** 底板の上の足（下の 2 本の柱の下、機械の座標 mm）と、その底板の上の点 [m] */
export const FEET: Pt[] = [
  [-46, -50],
  [46, -50],
];
export const onBottom = ([x]: Pt): Pt => [0.15 + x / 1000, 0.06];
/** 足の木への食い込みの硬さで決まる機械の上下・揺れの共振 550 Hz（η 0.15）。力は前のねじと底の足で半分ずつ受ける */
export const SEAT = { f: 550, eta: 0.15, share: 0.5 };

/* ===== 複素数の小道具 ===== */
export type Cx = [number, number];
export const cmul = (a: Cx, b: Cx): Cx => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
/** 1 自由度の共振 1 / (ω0²(1 + jη) − ω²) */
export const res = (w: number, w0: number, eta: number): Cx => {
  const re = w0 * w0 - w * w,
    im = w0 * w0 * eta,
    d = re * re + im * im;
  return [re / d, -im / d];
};

/* ===== 聞く位置: 前 1 m、横へ 30°・上へ 15° ずれた所 ===== */
export const LIS = { r: 1, sx: Math.sin(30 * DEG) * Math.cos(15 * DEG), sy: Math.sin(15 * DEG) };
/** ∫0^L sin(κx) e^{jαx} dx（κ = mπ/L） */
function sinInt(m: number, L: number, al: number): Cx {
  const ka = (m * Math.PI) / L;
  let d = ka * ka - al * al;
  if (Math.abs(d) < 1e-6 * ka * ka) d = 1e-6 * ka * ka;
  const s = m % 2 ? -1 : 1,
    E: Cx = [s * Math.cos(al * L), s * Math.sin(al * L)];
  return [(ka * (1 - E[0])) / d, (ka * -E[1]) / d];
}
/** 板の型 (m, n) が単位の速さで動くときの、聞く位置の音圧（バッフル付きのレイリー積分）。jωρ0/(2πr) まで含む */
export function farField(p: Panel, md: PlateMode, w: number): Cx {
  const k = w / C0,
    I = cmul(sinInt(md.m, p.a, k * LIS.sx), sinInt(md.n, p.b, k * LIS.sy)),
    g = (w * RHO0) / (2 * Math.PI * LIS.r);
  return [-g * I[1], g * I[0]];
}
/** バッフルのない小さな板（大きさ a）: 表と裏の打ち消し */
export const unbaffled = (w: number, a: number) => {
  const x = (w / C0) * a;
  return x / Math.sqrt(1 + x * x);
};
export const sinS = (md: PlateMode, p: Panel, x: number, y: number) =>
  Math.sin((md.m * Math.PI * x) / p.a) * Math.sin((md.n * Math.PI * y) / p.b);
/** 型の傾き（x, y） */
export const gradS = (md: PlateMode, p: Panel, x: number, y: number): Pt => [
  ((md.m * Math.PI) / p.a) * Math.cos((md.m * Math.PI * x) / p.a) * Math.sin((md.n * Math.PI * y) / p.b),
  ((md.n * Math.PI) / p.b) * Math.sin((md.m * Math.PI * x) / p.a) * Math.cos((md.n * Math.PI * y) / p.b),
];
