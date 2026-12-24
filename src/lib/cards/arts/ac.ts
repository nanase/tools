import { gbDot, mod, P, r1 } from '../draw';

/* スイッチとトランス。オンの間は左の輪に電流が流れて鉄心に磁気がたまり、オフの間は右の輪へ渡す */
export const loop = 2.4;
type Q = readonly [number, number];
const L: Q[] = [
    [8, 6],
    [44, 6],
    [44, 42],
    [8, 42],
    [8, 6],
  ],
  R: Q[] = [
    [76, 6],
    [110, 6],
    [110, 42],
    [76, 42],
    [76, 6],
  ];
const at = (p: readonly Q[], s: number): Q => {
  for (let i = 0; i + 1 < p.length; i++) {
    const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]);
    if (s <= l) return [p[i][0] + ((p[i + 1][0] - p[i][0]) * s) / l, p[i][1] + ((p[i + 1][1] - p[i][1]) * s) / l];
    s -= l;
  }
  return p[0];
};
const coil = (c: string, x: number, n: number, y0: number, h: number, d: number): string =>
  P(
    c,
    `M${x} ${y0}` +
      Array.from(
        { length: n },
        (_, i) => `C${x + d} ${r1(y0 + i * h)} ${x + d} ${r1(y0 + (i + 1) * h)} ${x} ${r1(y0 + (i + 1) * h)}`,
      ).join(''),
  );
export function art(t: number): string {
  /* 0〜0.5 がオン、0.5〜1 がオフ。止まっている絵は、磁気がたまった所 */
  const u = mod(t / loop + 0.36, 1),
    on = u < 0.5,
    k = on ? u * 2 : 2 - u * 2,
    a = on ? 0 : Math.min(1, (u - 0.5) / 0.06, (1 - u) / 0.06);
  let s =
    P('hd', 'M52 5H68V43H52Z') +
    `<g opacity="${r1(0.12 + 0.7 * k)}">${P('fa', 'M54.500 5H65.500V43H54.500Z')}</g>` +
    P('c', 'M54.500 5V43M65.500 5V43') +
    P('a', 'M8 18V6H44V9M44 39V42H34M18 42H8V30') +
    coil('a w', 44, 5, 9, 6, 8) +
    P('b', 'M76 12V6H80M88 6H110V17M110 35V42H76V36M94.500 6V21M94.500 27V42') +
    coil('b w', 76, 3, 12, 8, -8) +
    /* 平滑した 100 V 側の電源、スイッチ、ダイオード、つないだ機器 */
    P('c w', 'M2 21H14M2 27H14') +
    P('a', 'M8 18V20M8 28V30') +
    P('c w', a ? `M34 42L${r1(20 + 2 * a)} ${r1(42 - 10 * a)}` : 'M34 42H18') +
    gbDot('fc', 34, 42, 2.4) +
    gbDot('fc', 18, 42, 2.4) +
    P('fb', 'M80 1.500V10.500L87 6Z') +
    P('b w', 'M88 1.500V10.500') +
    P('c w', 'M89 21H100M89 27H100') +
    P(
      'fs',
      'M104.500 16H115.500Q117 16 117 17.500V34.500Q117 36 115.500 36H104.500Q103 36 103 34.500V17.500Q103 16 104.500 16Z',
    ) +
    P('fb', 'M112 20L106.500 27H110L108.500 32L114 25H110.500Z');
  const [p, len, c] = on ? [L, 144, 'fa'] : [R, 140, 'fb'];
  for (let i = 0; i < 8; i++) {
    const [x, y] = at(p, mod((i / 8) * len + u * 2 * len * 0.5, len));
    if (
      (on && x < 12 && y > 17 && y < 31) ||
      (!on && ((x > 102 && y > 14 && y < 37) || (y < 10 && x > 78 && x < 91))) ||
      (x === (on ? 44 : 76) && y > 8 && y < 40)
    )
      continue;
    s += gbDot('hd', x, y, 3) + gbDot(c, x, y, 2.1);
  }
  return s;
}
