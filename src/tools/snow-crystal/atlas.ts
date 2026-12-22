/** 図に並べる小さな結晶の絵（public/snow-crystal/atlas.webp）の並び。scripts/snow-crystal-atlas.ts が作る */

/** 絵 1 枚の大きさ [px]。横に温度、縦に余分な水蒸気の順で並ぶ */
export const TILE = 96;
export const TEMPS = [-2, -6, -10, -14, -18, -22, -27, -32] as const;
export const VAPORS = [0.27, 0.21, 0.15, 0.09, 0.035] as const;
export const ATLAS_FILE = 'snow-crystal/atlas.webp';
