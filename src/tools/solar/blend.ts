/** 色の混ぜ合わせ（0〜255 の [赤, 緑, 青]） */
export type RGB = readonly [number, number, number];

export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** x が a から b へ動く間に、0 から 1 へなめらかに変わる */
export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
