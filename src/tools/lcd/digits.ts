/** 7 つのセグメントでできた数字。座標は 1 桁を横 10・縦 18 とし、下向きが y */
export type P = readonly [number, number];
const T = 2.1;
const G = 0.22;
/** 横の電極（中心 y）と縦の電極（中心 x、上下の端） */
const bar = (y: number, k: 0 | 1 | 2): P[] => {
  const [a, b] = [G, 10 - G];
  if (k === 1)
    return [
      [a + T * 0.5, y],
      [a + T, y - T / 2],
      [b - T, y - T / 2],
      [b - T * 0.5, y],
      [b - T, y + T / 2],
      [a + T, y + T / 2],
    ];
  const [o, i] = k === 0 ? [y, y + T] : [y, y - T];
  return [
    [a + 0.35, o],
    [b - 0.35, o],
    [b - T, i],
    [a + T, i],
  ];
};
const side = (x: 0 | 10, top: boolean): P[] => {
  const s = x ? -1 : 1;
  const [o, i] = [x, x + s * T];
  const f = (y: number): number => (top ? y : 18 - y);
  return [
    [o, f(0.35 + G)],
    [i, f(T + G)],
    [i, f(9 - T / 2 - G)],
    [x + s * T * 0.5, f(9 - G)],
    [o, f(9 - T / 2 - G + 0.35)],
  ];
};
/** a b c d e f g の順 */
export const SEGS: P[][] = [
  bar(0, 0),
  side(10, true),
  side(10, false),
  bar(18, 2),
  side(0, false),
  side(0, true),
  bar(9, 1),
];
export const FONT = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
/** 電極の中心 */
export const MID: P[] = [
  [5, 1],
  [9, 5],
  [9, 13],
  [5, 17],
  [1, 13],
  [1, 5],
  [5, 9],
];
const LEAN = 0.09;
/** 右へ傾ける */
export const lean = ([x, y]: P): P => [x + (9 - y) * LEAN, y];
export function inside(poly: readonly P[], [x, y]: P): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = [poly[i], poly[j]];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
