/**
 * 水と蒸気の性質と、狭い所を通る沸騰した水の流れ。温度は °C、圧力は Pa。
 * 飽和の温度と圧力は IAPWS R7-97 の領域 4 の式、流れは均質平衡の ω 法（Leung）で求める
 */

/** 重力加速度 [m/s²]・水の比熱 [J/(kg·K)]・0 °C の絶対温度 [K] */
export const GRAVITY = 9.80665;
export const CP = 4220;
const KELVIN = 273.15;

/** 領域 4 の係数 n1〜n10。先頭の 0 は番号を合わせるための空き */
const N = [
  0, 0.11670521452767e4, -0.72421316703206e6, -0.17073846940092e2, 0.1202082470247e5, -0.32325550322333e7,
  0.1491510861353e2, -0.48232657361591e4, 0.40511340542057e6, -0.23855557567849, 0.65017534844798e3,
];

/** 沸点 [°C] */
export function tsat(p: number): number {
  const b = (p / 1e6) ** 0.25,
    e = b * b + N[3] * b + N[6],
    f = N[1] * b * b + N[4] * b + N[7],
    g = N[2] * b * b + N[5] * b + N[8],
    d = (2 * g) / (-f - Math.sqrt(f * f - 4 * e * g));
  return (N[10] + d - Math.sqrt((N[10] + d) ** 2 - 4 * (N[9] + N[10] * d))) / 2 - KELVIN;
}

/** 飽和蒸気圧 [Pa] */
export function psat(t: number): number {
  const k = t + KELVIN,
    th = k + N[9] / (k - N[10]),
    a = th * th + N[1] * th + N[2],
    b = N[3] * th * th + N[4] * th + N[5],
    c = N[6] * th * th + N[7] * th + N[8];
  return 1e6 * ((2 * c) / (-b + Math.sqrt(b * b - 4 * a * c))) ** 4;
}

/** 飽和した水の密度 [kg/m³]。80〜130 °C の近似 */
export const waterDensity = (t: number): number => 995.6 - 0.0128 * t - 0.00357 * t * t;
/** 飽和した蒸気の密度 [kg/m³] */
export const steamDensity = (p: number, t: number): number => (p / (461.5 * (t + KELVIN))) * 1.012;
/** 蒸発熱 [J/kg] */
export const latentHeat = (t: number): number => 2500.9e3 - 2365 * t - 0.33 * t * t;

export interface Jet {
  /** 狭い所の質量流束 [kg/(m²·s)] */
  flux: number;
  /** 大気圧まで広がったときの速さ [m/s] */
  speed: number;
}

/** 圧力 p0・水温 t0・乾き度 x0 の水が、狭い所を通って圧力 pb の側へ出る流れ。流束は音速で頭打ちになる */
export function jet(p0: number, t0: number, x0: number, pb: number): Jet {
  const vl = 1 / waterDensity(t0),
    vfg = 1 / steamDensity(p0, t0) - vl,
    v0 = vl + x0 * vfg,
    w = Math.max(1.01, (x0 * vfg) / v0 + (CP * (t0 + KELVIN) * p0 * (vfg / latentHeat(t0)) ** 2) / v0),
    /* 流束が最も大きくなる圧力の比で 0 になる */
    critical = (n: number): number =>
      n * n + (w * w - 2 * w) * (1 - n) ** 2 + 2 * w * w * Math.log(n) + 2 * w * w * (1 - n),
    /** 圧力の比 n まで広がる間の仕事 */
    work = (n: number): number => Math.max(0, -2 * (w * Math.log(n) + (w - 1) * (1 - n)));
  let lo = 1e-3,
    hi = 0.99999;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (critical(m) > 0) hi = m;
    else lo = m;
  }
  const back = pb / p0,
    n = Math.max((lo + hi) / 2, back);
  if (n >= 0.99999) return { flux: 0, speed: 0 };
  return {
    flux: (Math.sqrt(p0 / v0) * Math.sqrt(work(n))) / (w * (1 / n - 1) + 1),
    speed: Math.sqrt(p0 * v0 * work(back)),
  };
}
