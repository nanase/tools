import { mod, P, r1, TAU } from '../draw';

/* サイレン: 屋上の機械から町へ広がる音。届いた家の窓が灯る */
export const loop = 3.6;
const SX = 25,
  SY = 16;
/** 家の左端・幅・壁の上端 */
const HOUSES: readonly [number, number, number][] = [
  [58, 14, 33],
  [79, 13, 35],
  [100, 14, 32],
];
const box = (x: number, y: number, w: number, h: number): string => `M${r1(x)} ${r1(y)}h${r1(w)}v${r1(h)}h${r1(-w)}Z`;

export function art(t: number): string {
  const f = t / loop;
  let s = '';
  /* 音の波。家の後ろを通って広がる */
  for (let k = 0; k < 3; k++) {
    const u = mod(f + k / 3 + 0.09, 1),
      r = 24 + 74 * u,
      a0 = -0.62,
      a1 = Math.asin(Math.min(0.62, (44 - SY) / r));
    s += P(
      'b w',
      `M${r1(SX + r * Math.cos(a0))} ${r1(SY + r * Math.sin(a0))}A${r1(r)} ${r1(r)} 0 0 1 ${r1(SX + r * Math.cos(a1))} ${r1(SY + r * Math.sin(a1))}`,
      ` opacity="${Math.min(1, 1.5 * (1 - u), 12 * u).toFixed(2)}"`,
    );
  }
  /* 建物 */
  const B = 'M6 31H44V46H6Z';
  s += P('hd', B) + P('fc', B, ' fill-opacity=".25"') + P('c', `${B}M3 46H117`);
  s += P('fc', box(12, 35.5, 4, 5.5) + box(23, 35.5, 4, 5.5) + box(34, 35.5, 4, 5.5));
  /* 屋上の機械: モーターと 4 つの筒 */
  s += P('c', 'M5 28.5H45M10 28.5V25M40 28.5V25');
  [5, 13.5, 28.5, 37].forEach((x, k) => {
    s += P('hd', box(x, 6, 8, 19)) + P('fa', box(x, 6, 8, 19), ' fill-opacity=".55"');
    let d = '';
    for (let i = 0; i < 6; i++) {
      const a = mod((i + 0.2 + k * 0.4) / 6 + f * 2, 1) * TAU - TAU / 4;
      if (Math.cos(a) > 0.35) d += box(x + 2.2, 15.5 + 9 * Math.sin(a) - 1.4 * Math.cos(a), 3.6, 2.8 * Math.cos(a));
    }
    s += P('hd', d) + P('c t', d) + P('c', box(x, 6, 8, 19));
  });
  s += P('fs', 'M21.5 9H28.5V24H21.5Z') + P('c t', 'M21.5 13H28.5M21.5 16.5H28.5M21.5 20H28.5');
  /* 家。波が通ったときに窓が明るくなり、だんだん戻る */
  HOUSES.forEach(([x, w, y]) => {
    const q = mod(f - (x + w / 2 - SX - 24) / 74 + 0.09, 1 / 3) * 3,
      on = Math.max(0, 1 - 1.25 * q),
      H = `M${x} 46V${y}L${x + w / 2} ${y - 7}L${x + w} ${y}V46Z`,
      win = box(x + w / 2 - 2.5, y + 3, 5, 5);
    s +=
      P('hd', H) +
      P('fc', H, ' fill-opacity=".15"') +
      P('c', `${H}M${x - 2.4} ${y + 2.4}L${x + w / 2} ${y - 7}L${x + w + 2.4} ${y + 2.4}`);
    s +=
      P('hd', win) +
      P('fc', win, ' style="opacity:.45"') +
      P('sn', win, ` style="opacity:${on.toFixed(2)}"`) +
      P('c t', win);
  });
  return s;
}
