import { ease, mod, P, r1 } from '../draw';

export const loop = 5;

/* FLAC: 波を描いた紙が屏風のように畳まれ、開くと同じ波に戻る */
const N = 6,
  F = (u: number): number => 9 * Math.sin(u * 2 * Math.PI * 1.5 + 0.4) + 4 * Math.sin(u * 2 * Math.PI * 4);
export function art(t: number): string {
  const u = mod(t / loop + 0.18, 1),
    k = ease(u < 0.5 ? u * 2.4 - 0.1 : 2.3 - 2.4 * u),
    w = 18.4 * (1 - 0.84 * k),
    d = 9 * Math.sin(k * 1.35),
    x0 = 60 - (N * w) / 2,
    y = (e: number): number => (e % 2 ? d / 2 : -d / 2);
  let s = '',
    line = '';
  for (let i = 0; i < N; i++) {
    const a = x0 + i * w,
      b = a + w,
      ya = y(i),
      yb = y(i + 1),
      q = `M${r1(a)} ${r1(7 + ya)}L${r1(b)} ${r1(7 + yb)}V${r1(41 + yb)}L${r1(a)} ${r1(41 + ya)}Z`;
    s += P('hd', q) + P(i % 2 ? 'fc' : 'fb', q, ` fill-opacity="${i % 2 ? 0.26 : 0.1}"`) + P('c t', q);
    for (let j = i ? 1 : 0; j <= 10; j++) {
      const f = j / 10;
      line += `${line ? 'L' : 'M'}${r1(a + w * f)} ${r1(24 + ya + (yb - ya) * f - F((i + f) / N))}`;
    }
  }
  return s + P(k > 0.55 ? 'a w' : 'b w', line);
}
