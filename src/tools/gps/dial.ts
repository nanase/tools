/** つまみの位置（-1〜1）と時計の誤差 [s]。6 割までは線が地球の上にある ±9 ms、残りで ±1 時間 */
const NEAR = 0.6;
const MS9 = 0.009;
const FAST = Math.log(3600 / MS9) / (1 - NEAR);
export const clockErr = (p: number): number => {
  const a = Math.abs(p);
  return Math.sign(p) * (a < NEAR ? (MS9 * a) / NEAR : MS9 * Math.exp((a - NEAR) * FAST));
};
export const clockPos = (e: number): number => {
  const a = Math.abs(e);
  return Math.sign(e) * (a < MS9 ? (a / MS9) * NEAR : NEAR + Math.log(a / MS9) / FAST);
};
