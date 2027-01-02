/** タングステンの性質。値の出典と、確かめられていない範囲は SOURCES.md にある */

/** 室温 [K] */
export const T0 = 293;
/** シュテファン＝ボルツマン定数 [W/(m²·K⁴)] */
export const SB = 5.670374e-8;
/** 密度 [kg/m³] と融点 [K] */
export const DENSITY = 19250;
export const MELT = 3695;

type Table = readonly (readonly [number, number])[];
/** 表の間をまっすぐ結んだ値。表の外は端の 2 点を延ばす */
function at(t: Table, x: number): number {
  let i = 1;
  while (i < t.length - 1 && x > t[i][0]) i++;
  const [x0, y0] = t[i - 1];
  const [x1, y1] = t[i];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}
/** 温度 [K] の関数を 10 K ごとの表にして、速く求められるようにする */
export function lut(f: (T: number) => number): (T: number) => number {
  const a = Float64Array.from({ length: 420 }, (_, i) => f(i * 10));
  return (T) => {
    const u = Math.min(418, Math.max(0, T / 10));
    const i = Math.floor(u);
    return a[i] + (a[i + 1] - a[i]) * (u - i);
  };
}

/** 抵抗率 [µΩ·cm] */
const RHO: Table = [
  [200, 3.4],
  [300, 5.65],
  [500, 10.56],
  [700, 16.09],
  [1000, 24.93],
  [1300, 34.08],
  [1600, 43.55],
  [2000, 56.67],
  [2400, 70.39],
  [2600, 77.49],
  [2800, 84.7],
  [3000, 92.04],
  [3200, 99.54],
  [3400, 107.2],
  [3655, 117.1],
  [4200, 138],
];
/** 全放射率。1500〜2400 K は資料の値、ほかは延長 */
const EPS: Table = [
  [200, 0.02],
  [300, 0.024],
  [700, 0.068],
  [1000, 0.114],
  [1500, 0.192],
  [1800, 0.236],
  [2000, 0.26],
  [2200, 0.279],
  [2400, 0.296],
  [2600, 0.311],
  [2800, 0.323],
  [3000, 0.334],
  [3655, 0.35],
  [4200, 0.355],
];
const CP: Table = [
  [200, 128],
  [300, 132],
  [1000, 148],
  [2000, 172],
  [2800, 205],
  [3400, 245],
  [4200, 260],
];
const KW: Table = [
  [200, 185],
  [300, 174],
  [600, 137],
  [1000, 118],
  [1500, 107],
  [2000, 100],
  [2800, 92],
  [3400, 90],
  [4200, 88],
];
/** 波長 [nm] ごとの放射率（2800 K 付近の近似）。可視光の側が高い */
const EL: Table = [
  [300, 0.47],
  [400, 0.465],
  [500, 0.453],
  [600, 0.44],
  [700, 0.427],
  [800, 0.41],
  [900, 0.387],
  [1000, 0.362],
  [1200, 0.312],
  [1500, 0.262],
  [2000, 0.215],
  [2500, 0.185],
  [3000, 0.165],
  [4000, 0.14],
  [6000, 0.115],
  [10000, 0.09],
  [30000, 0.05],
];

/** 抵抗率 [Ω·m] */
export const resistivity = lut((T) => at(RHO, T) * 1e-8);
/** 全放射率 */
export const emissivity = lut((T) => at(EPS, T));
/** 比熱 [J/(kg·K)] */
export const heatCapacity = lut((T) => at(CP, T));
/** 熱伝導率 [W/(m·K)] */
export const conductivity = lut((T) => at(KW, T));
/** 波長 [nm] の放射率 */
export const emissivityAt = (nm: number): number => at(EL, nm);
