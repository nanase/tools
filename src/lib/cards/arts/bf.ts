import { mod, P, pl, r1 } from '../draw';

export const loop = 8;

/* 分岐図: 左はクモの巣図（青が y = r x (1 − x)、灰が y = x）、右は同じ高さに並べた x_n の時系列。
   r を 3.5 → 3.9 → 2.8 → 3.2 → 3.5 と替え、そのたびに折れ線を初めの値から引き直す */
const RS = [3.5, 3.92, 2.8, 3.2],
  X = (v: number): number => 4 + 64 * v,
  Y = (v: number): number => 44.5 - 41 * v,
  M = 15,
  sx = (n: number): number => 77 + (39 * n) / M;
export function art(t: number): string {
  /* 1 つの r に 2 s。止まっている絵は r = 3.5 を引き終えたところ */
  const u = mod(t + 1.6, loop),
    k = Math.floor(u / 2 + 1e-9) % 4,
    w = u - 2 * k,
    e = w < 0.4 ? (1 - Math.cos((Math.PI * w) / 0.4)) / 2 : 1,
    r = RS[(k + 3) % 4] + (RS[k] - RS[(k + 3) % 4]) * e,
    n = Math.min(M, Math.max(0, Math.floor((w - 0.4) * 14))),
    out = w > 1.85 ? 1 - (w - 1.85) / 0.15 : 1;
  const web: [number, number][] = [],
    ser: [number, number][] = [];
  let x = 0.17;
  web.push([X(x), Y(0)]);
  ser.push([sx(0), Y(x)]);
  for (let i = 0; i < n; i++) {
    const y = r * x * (1 - x);
    web.push([X(x), Y(y)], [X(y), Y(y)]);
    ser.push([sx(i + 1), Y(y)]);
    x = y;
  }
  const par: [number, number][] = [];
  for (let i = 0; i <= 28; i++) par.push([X(i / 28), Y((r * (i / 28) * (28 - i)) / 28)]);
  return (
    P('c t', `M4 3.5V44.5H68M75 44.5H116M4 44.5L68 3.5`) +
    P('b', pl(par)) +
    (w < 0.4
      ? ''
      : `<g opacity="${r1(out)}">${n ? P('a', pl(web)) + P('a t', pl(ser)) : ''}${P(
          'fa',
          ser.map(([a, b]) => `M${r1(a - 1.4)} ${r1(b)}a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0 -2.8 0Z`).join(''),
        )}</g>`)
  );
}
