/**
 * 有効数字 3 桁に丸める（3 桁目の位で 2 回丸める。1 kHz 未満は 1 Hz、10 kHz 未満は 10 Hz、それ以上は 100 Hz の刻み）。
 * v は正の値
 */
export const roundSig3 = (v: number): number => {
  const p = 10 ** (Math.floor(Math.log10(v)) - 2);
  return Math.round(Math.round(v / p) * p);
};
