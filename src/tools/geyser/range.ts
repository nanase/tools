/** 「熱と水の地図」の範囲と、温泉の種類。どちらの軸も対数で等間隔に区切る */

const spread = (min: number, max: number) => ({
  min,
  max,
  /** 0〜1 の割合を値にする */
  value: (u: number): number => min * (max / min) ** u,
  share: (v: number): number => Math.log(v / min) / Math.log(max / min),
});
/** 流れ込む水 [kg/s] と地下の熱 [W] */
export const INFLOW = spread(0.25, 16);
export const HEAT = spread(1e5, 1.5e6);
/** 1 辺の格子点の数 */
export const CELLS = 13;

/** 温泉・間欠泉・蒸気・噴き続ける泉 */
export const KINDS = ['pool', 'geyser', 'steam', 'spouter'] as const;
export type Kind = (typeof KINDS)[number];
