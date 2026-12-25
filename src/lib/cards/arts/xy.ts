import { mod, P, r1, TAU } from '../draw';

/** [拍, 板, ばち] */
const TUNE = [
    [0, 2, 0],
    [1, 6, 1],
    [2, 4, 0],
    [3, 8, 1],
    [4, 5, 0],
    [5, 7, 1],
    [6, 3, 0],
    [7, 6, 1],
  ],
  N = 10;
export const loop = 3.2;
const BEAT = loop / 8,
  x = (k: number): number => 7 + 10.7 * k,
  top = (k: number): number => 5 + 0.85 * k,
  len = (k: number): number => 38 - 2.05 * k,
  bar = (k: number, d = 0): string => `M${r1(x(k))} ${r1(top(k) + d)}h8.2v${r1(len(k))}h-8.2Z`;
/* 上から見た木琴。2 本のばちが交互に叩き、鳴った板は青くなる */
export function art(t: number): string {
  const u = mod(t + 0.07, loop);
  let s = '';
  for (const q of [0.22, 0.78]) s += P('c', `M2 ${r1(top(-0.4) + q * len(-0.4))}L118 ${r1(top(9.9) + q * len(9.9))}`);
  let glow = '';
  for (let k = 0; k < N; k++) {
    const h = Math.min(...TUNE.filter((n) => n[1] === k).map((n) => mod(u - n[0] * BEAT, loop)), 9),
      d = bar(k, h < 0.5 ? 1.1 * Math.exp(-6 * h) * Math.cos(TAU * 7 * h) : 0);
    s += P('hd', d) + P('fa', d, ' fill-opacity=".5"');
    if (h < 0.7) glow += P('fb', d, ` opacity="${r1(0.75 * (1 - h / 0.7))}"`);
    s += P('c', d);
    for (const q of [0.22, 0.78])
      glow += `<circle class="fc" cx="${r1(x(k) + 4.1)}" cy="${r1(top(k) + q * len(k))}" r=".9"/>`;
  }
  s += glow;
  for (const m of [0, 1]) {
    const mine = TUNE.filter((n) => n[2] === m),
      i = mine.findIndex((n, j) => mod(u - n[0] * BEAT, loop) < mod(mine[(j + 1) % 4][0] - n[0], 8) * BEAT),
      a = mine[i],
      b = mine[(i + 1) % 4],
      f = mod(u - a[0] * BEAT, loop) / (2 * BEAT),
      e = f * f * (3 - 2 * f),
      kx = x(a[1]) + 4.1 + (x(b[1]) - x(a[1])) * e,
      y = 23 - 9 * Math.sin(Math.PI * f),
      dx = m ? 15 : -15;
    s += P('hl', `M${r1(kx)} ${r1(y)}l${dx} 26`) + P('c', `M${r1(kx)} ${r1(y)}l${dx} 26`);
    s += `<circle class="fs" cx="${r1(kx)}" cy="${r1(y)}" r="4"/>`;
  }
  return s;
}
