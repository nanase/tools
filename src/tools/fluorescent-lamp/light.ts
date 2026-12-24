/** 管の温度から求める明るさと、電気のエネルギーの行き先 */

/** 水銀の蒸気の量。40 °Cを 1 とする */
export const vapor = (temp: number): number => Math.exp(((3260 * (temp - 40)) / ((temp + 273) * 313)) * 2.25);
/** 明るさ。40 °Cを 1 とする。水銀が少ないと紫外線が減り、多いと紫外線がほかの水銀に吸われて減る */
export function brightness(temp: number): number {
  const x = Math.log(vapor(temp)),
    loss = x < 0 ? 0.15 * (1 + 0.12 * x * x) : 0.12;
  return 1 / (1 + loss * x * x);
}
export interface Shares {
  /** 紫外線・水銀が直接出す目に見える光・残りの熱。足すと 100 % */
  uv: number;
  direct: number;
  warm: number;
  /** 紫外線のうち、蛍光体で目に見える光に変わる分 */
  glow: number;
}
/** 新品の管が 40 °C で出す、目に見える光の割合 [%]。明るさはこれを 100 % とする */
export const FULL = 25;
/** 点灯中のエネルギーの行き先 [%]。worn は新品を 1 とした、管の弱りによる明るさ */
export function shares(temp: number, coat: boolean, worn = 1): Shares {
  const b = brightness(temp),
    uv = 60 * b,
    direct = 2.5 * b * worn;
  return { uv, direct, warm: 100 - uv - direct, glow: coat ? uv * 0.375 * worn : 0 };
}
/** 点灯中の明るさ [%] */
export function level(temp: number, coat: boolean, worn: number): number {
  const { direct, glow } = shares(temp, coat, worn);
  return (100 * (direct + glow)) / FULL;
}
