/**
 * 斜めに構えたリコーダーの全体。バロック式の指使いでドからドまでの音階を吹き、ふさいだ孔を黄で示す。音の波は歌口から出る
 */
import { ease, mod, P, r1 } from '../draw';
export const loop = 4.8;
/** ド レ ミ ファ ソ ラ シ ド（表の 7 つの孔。1 = ふさぐ） */
const F = ['1111111', '1111110', '1111100', '1111011', '1110000', '1100000', '1000000', '0100000'];
const HX = [47, 54, 61, 69, 76, 83, 98],
  HEAD = 'M3 21.2Q10 18.4 17 17.6L37 17.8V30.2L17 30.4Q8 30 3 25.6Z',
  RING = 'M37 16.2Q40 15.2 43 16.2V31.8Q40 32.8 37 31.8Z',
  BODY = 'M43 17.6L90 18.8V29.2L43 30.4Z',
  FOOT = 'M92.5 18.8Q103 19.6 109 18.2Q112.5 17.4 116 17.8V30.2Q112.5 30.6 109 29.8Q103 28.4 92.5 29.2Z';
export function art(t: number): string {
  const f = F[Math.floor(mod(t + 2.4, loop) / 0.6 + 1e-9) % 8];
  let w = '',
    h = '';
  for (let i = 0; i < 3; i++) {
    const g = i + mod((t * 5) / 4.8 + 0.4, 1),
      r = 5 + 4.3 * g,
      at = (d: number) =>
        `${r1(29.5 + r * Math.cos((d * Math.PI) / 180))} ${r1(18 + r * Math.sin((d * Math.PI) / 180))}`,
      o = r1(ease(g * 3) * Math.min(1, (3 - g) / 1.3));
    if (o > 0) w += P('a', `M${at(-133)}A${r1(r)} ${r1(r)} 0 0 1 ${at(-66)}`, ` opacity="${o}"`);
  }
  HX.forEach((x, i) => {
    h +=
      f[i] === '1'
        ? `<circle class="fa" cx="${x}" cy="24" r="3"/>`
        : `<circle class="fs t" cx="${x}" cy="24" r="2.1"/>`;
  });
  const shade = (d: string) => `${P('hd', d)}<g opacity=".4">${P('fc', d)}</g>${P('c', d)}`;
  return `<g transform="rotate(9.5 60 24) translate(0 6.4)">${w}${shade(HEAD)}${shade(BODY)}${shade(FOOT)}${P('fs', RING)}${P('fs', 'M90 17.6h2.5v12.8h-2.5Z')}${P('hd', 'M24 19.6h11.6V27.2H24Z')}${P('c', 'M24 27.2V19.6H35.6V27.2Z')}${P('fc', 'M24.6 27L35.4 20V27Z')}${h}</g>`;
}
