import { gbDot, gbGear, mod, P, TAU } from '../draw';

export const loop = 2;

/* 変速機: 噛み合う 2 枚の歯車から軸でスプロケットへ伝え、チェーンが右へ流れる。
     1 周（12 コマ/s で 24 コマ）で、歯車はどちらも 4 歯、スプロケットとチェーンは 3 歯ずつ進む */
export function art(t: number): string {
  const k = mod(Math.floor(t * 12 + 1e-9), 24),
    u = k / 24,
    a1 = (u * 4 * TAU) / 10,
    a2 = (-u * 4 * TAU) / 17 + Math.PI + Math.PI / 17,
    a3 = (-u * 3 * TAU) / 9;
  let s = P('c', gbGear(18, 25, 10, 10, a1)) + gbDot('c', 18, 25, 2.5);
  s += P('a', gbGear(46, 25, 17, 17, a2)) + gbDot('a', 46, 25, 3);
  s += P('a t', 'M49 25H84') + P('a', gbGear(88, 25, 8, 9, a3)) + gbDot('a', 88, 25, 2);
  s += P('b', 'M88 16.5H118M88 33.5H118');
  for (let x = 92 + (k % 8); x < 118; x += 8) s += gbDot('fb', x, 16.5, 1.3) + gbDot('fb', 210 - x, 33.5, 1.3);
  return s;
}
