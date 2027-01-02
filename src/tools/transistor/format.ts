/** 図とグラフに出す抵抗・倍率の文字。電圧と電流は lib/circuit/format.ts */
export const ohmText = (r: number): string =>
  r < 1e6 ? `${Math.round(r / 1000)} kΩ` : `${Number((r / 1e6).toFixed(2))} MΩ`;
/** 10 倍に満たない間だけ、小数を 1 桁出す */
export const timesText = (x: number): string => `${x < 9.95 ? x.toFixed(1) : Math.round(x)} 倍`;
