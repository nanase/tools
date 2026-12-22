import { mod, P, r1, TAU } from '../draw';

export const loop = 2;

/** 1 mm を 0.112 とした実物の寸法: 全長 1000・胴 490×370・弦長 650。ナットは x 25、サドルは x 98 */
const BODY =
    'M61.5 24V15.5Q61.5 7.5 70 7.5C76.5 7.5 78.5 11 84 11C90 11 92 3.3 100.5 3.300C110.5 3.3 116 12 116 24C116 36 110.5 44.7 100.5 44.700C92 44.7 90 37 84 37C78.5 37 76.5 40.5 70 40.500Q61.5 40.5 61.5 32.5Z',
  NECK = 'M25 20.600L73.5 19.800V28.200L25 27.400Z',
  HEAD = 'M25 20.600L20 19H6Q4 19 4 21V27Q4 29 6 29H20L25 27.400Z',
  PEGS = 'M8.5 19V15.5M13 19V15.5M17.5 19V15.5M8.5 29V32.5M13 29V32.5M17.5 29V32.5',
  FRETS = [1, 2, 3, 4, 5, 7, 9, 12, 15].map((n) => `M${r1(98 - 73 * 2 ** (-n / 12))} 20.300V27.7`).join('');
/** 胴・ネック・ヘッド・弦。x0〜x1 の弦のうち 1 本が幅 a で振れる */
const guitar = (a: number): string =>
  P('hd', BODY) +
  P('fc', BODY, ' fill-opacity=".34"') +
  P('c', BODY) +
  '<circle class="hd" cx="80" cy="24" r="6.6"/><circle class="fc" cx="80" cy="24" r="5"/><circle class="b" cx="80" cy="24" r="7"/>' +
  P('fs', NECK) +
  P('c t', FRETS) +
  P('c', NECK) +
  P('fs', HEAD) +
  P('c', PEGS) +
  P('fc', 'M96.3 14.5h3.600v19h-3.600Z', ' style="opacity:1"') +
  P('c t', 'M20 22.200L98 21.200M20 25.800L98 26.8') +
  P('a', `M25 24Q61.5 ${r1(24 - 2 * a)} 98 24Q61.5 ${r1(24 + 2 * a)} 25 24Z`);

/* ギター: ヘッドを左上に向けて斜めに置いた全体と、サウンドホールを中心に広がる音の波。波は胴のすぐ外の左下と右に描く */
export function art(t: number): string {
  const u = mod(t, loop);
  const arc = (r: number, a: number, b: number): string => {
    const p = (deg: number): string =>
      `${r1(72 + r * Math.cos((deg * Math.PI) / 180))} ${r1(23.8 + r * Math.sin((deg * Math.PI) / 180))}`;
    return `M${p(a)}A${r1(r)} ${r1(r)} 0 0 1 ${p(b)}`;
  };
  let w = '';
  for (let i = 0; i < 3; i++) {
    const g = i + mod(2 * u, 1),
      o = r1(Math.min(1, 3 * g, (3 - g) / 1.4));
    if (o > 0)
      w += P(
        'a',
        arc(24 + 6 * g, Math.max(138, 180 - (Math.asin(21 / (24 + 6 * g)) * 180) / Math.PI), 170) +
          arc(32 + 4.5 * g, -20, 22),
        ` opacity="${o}"`,
      );
  }
  return `${w}<g transform="translate(72 23.8) rotate(14) scale(.8) translate(-80 -24)">${guitar(2.4 * (0.35 + 0.65 * Math.abs(Math.cos(TAU * 2 * u))))}</g>`;
}
