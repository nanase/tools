/** 7 セグメントの棒の形と、数字ごとに光らせる棒 */
export const LIT: Readonly<Record<string, string>> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abged',
  '3': 'abgcd',
  '4': 'fgbc',
  '5': 'afgcd',
  '6': 'afgedc',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  '-': 'g',
  '': '',
};
export const SEGS = 'abcdefg';
/** 幅 1・高さ 1.8 のけたの中の棒。太さ t、少し右へ傾ける */
export function segPath(s: string, t = 0.15): [number, number][] {
  const g = 0.035,
    h = t / 2,
    H = (y: number): [number, number][] => [
      [h + g, y],
      [t + g, y - h],
      [1 - t - g, y - h],
      [1 - h - g, y],
      [1 - t - g, y + h],
      [t + g, y + h],
    ],
    V = (x: number, y0: number, y1: number): [number, number][] => [
      [x, y0 + g],
      [x + h, y0 + h + g],
      [x + h, y1 - h - g],
      [x, y1 - g],
      [x - h, y1 - h - g],
      [x - h, y0 + h + g],
    ],
    top = h,
    mid = 0.9,
    bot = 1.8 - h;
  const p = {
    a: H(top),
    g: H(mid),
    d: H(bot),
    f: V(h, top, mid),
    b: V(1 - h, top, mid),
    e: V(h, mid, bot),
    c: V(1 - h, mid, bot),
  }[s as 'a'];
  return p.map(([x, y]) => [x + (0.9 - y) * 0.09, y]);
}
