/** 1-Wire: 信号線が High の間は、流れてきた電流がセンサの中のコンデンサにたまる。Low の間は、たまった分で動く */
import { ease, mod, P, r1 } from '../draw';

export const loop = 2.5;

/** 通信が Low になる時点（1 周の中の割合） */
const FALL = 0.62;
const switchPlate = 'M14 32H30M17.5 36.5H26.5M20.5 41H23.5';

export function art(t: number): string {
  const u = mod(t + 1.2, loop) / loop,
    low = u > FALL,
    level = low ? 1 - ((u - FALL) / (1 - FALL)) * 0.62 : 0.38 + 0.62 * ease(u / 0.5),
    /* コンデンサの電荷の上の面 */
    top = Math.min(38.5, 41 - 21 * level);
  let s = '<path class="fs" d="M52 3H113Q117 3 117 7V41Q117 45 113 45H52Q48 45 48 41V7Q48 3 52 3Z"/>';
  s += P(low ? 'kr w' : 'b w', 'M3 10H60V17H68');
  s += P(low ? 'c t' : 'a', 'M68 17H75') + P(low ? 'c' : 'fa', 'M75 12.5L83 17L75 21.5Z');
  s += P(low ? 'c t' : 'a', 'M83 12V22M83 17H99V20');
  s += '<rect class="hd" x="90" y="20" width="18" height="21" rx="2.5"/>';
  s += `<rect class="fa" x="91.5" y="${r1(top)}" width="15" height="${r1(39.5 - top)}"/>`;
  s += '<rect class="c" x="90" y="20" width="18" height="21" rx="2.5"/>';
  if (low) return s + P('kr w', 'M22 10V32') + P('kr', switchPlate);
  for (let i = 0; i < 4; i++) s += `<circle class="fa" cx="${r1(mod(t * 22.4 + i * 14, 56) + 3)}" cy="10" r="2.2"/>`;
  return s + P('c', `M22 10V14L31 30${switchPlate}`);
}
