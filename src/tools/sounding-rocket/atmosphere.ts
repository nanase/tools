/** 標準大気と、高さで変わる風。長さは m、気温は K、気圧は Pa */
import { clamp, smooth } from './vec';

/** 発射地点の標高 [m] */
export const BASE = 1191;
/** 標準の重力加速度 [m/s²]・乾いた空気の気体定数 [J/(kg·K)]・地球の半径 [m] */
export const G0 = 9.80665,
  RG = 287.053,
  RE = 6371e3;

/** 標準大気の層: 下の端の高さ [m]・そこの気温 [K]・高さ 1 m ごとの気温の変化 [K]。86 km から上は近似 */
const LV = [
  [0, 288.15, -0.0065],
  [11e3, 216.65, 0],
  [20e3, 216.65, 0.001],
  [32e3, 228.65, 0.0028],
  [47e3, 270.65, 0],
  [51e3, 270.65, -0.0028],
  [71e3, 214.65, -0.002],
  [86e3, 186.9, 0],
  [95e3, 188, 0.0012],
] as const;

/** 標準大気。地上の気温の差は対流圏の上端までに 0 へ戻す。気圧は高さ 50 m ごとに積み上げる */
export class Air {
  private readonly lp: Float64Array;
  constructor(readonly dT: number) {
    const n = 4001;
    this.lp = new Float64Array(n);
    this.lp[0] = Math.log(101325);
    for (let i = 1; i < n; i++) {
      const h = (i - 0.5) * 50;
      this.lp[i] = this.lp[i - 1] - ((G0 * (RE / (RE + h)) ** 2) / RG / this.temp(h)) * 50;
    }
  }
  /** 海面からの高さ h の気温 [K] */
  temp(h: number): number {
    let i = LV.length - 1;
    while (i && h < LV[i][0]) i--;
    return LV[i][1] + LV[i][2] * (h - LV[i][0]) + this.dT * clamp(1 - (h - BASE) / 11e3, 0, 1.1);
  }
  at(h: number): { T: number; p: number; r: number; a: number } {
    const x = clamp(h / 50, 0, 3999.99),
      i = Math.floor(x),
      T = this.temp(h),
      p = Math.exp(this.lp[i] + (this.lp[i + 1] - this.lp[i]) * (x - i));
    return { T, p, r: p / RG / T, a: Math.sqrt(1.4 * RG * T) };
  }
}

/** 風の強さの高さによる変化（地上 10 m を 1 とする）。上空ほど強く、高さ 11 km 付近でいちばん強い */
export const windAt = (h: number): number =>
  clamp(Math.max(h, 0.5) / 10, 0.05, 60) ** 0.16 *
  (1 + 1.6 * Math.exp(-(((h - 10.5e3) / 5e3) ** 2))) *
  (1 - 0.7 * smooth(16e3, 26e3, h)) *
  (1 - smooth(60e3, 90e3, h));
