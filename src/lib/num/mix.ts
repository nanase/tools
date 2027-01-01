export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** a から b までの間を、両端がなめらかな 0〜1 にする */
export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
