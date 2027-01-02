/** ARP: 1 台が全員に問い合わせ（封筒が分かれて届く）、本人だけが応答する。線の先の 4 台は左からプリンタ・テレビ・NAS・ルータ */
import { mod, P, r1 } from '../draw';
export const loop = 4.4;
type XY = [number, number];
/** 封筒 */
const mail = (c: string, x: number, y: number, k: number): string => {
  const w = 5 * k,
    h = 3.6 * k,
    b = `M${r1(x - w)} ${r1(y - h)}h${r1(2 * w)}v${r1(2 * h)}h${r1(-2 * w)}Z`;
  return P('hd', b) + P(c, `${b}M${r1(x - w)} ${r1(y - h)}l${r1(w)} ${r1(h * 1.14)}l${r1(w)} ${r1(-h * 1.14)}`);
};
/** 折れ線 p の上で、始点から全長の f 倍（0〜1）進んだ点 */
const run = (p: readonly XY[], f: number): XY => {
  const l = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1]));
  let d = Math.max(0, Math.min(1, f)) * l.reduce((a, b) => a + b, 0),
    i = 0;
  while (i < l.length - 1 && d > l[i]) d -= l[i++];
  const k = d / l[i];
  return [p[i][0] + (p[i + 1][0] - p[i][0]) * k, p[i][1] + (p[i + 1][1] - p[i][1]) * k];
};
/** 線で書いた ? */
const ask = (c: string, x: number, y: number): string =>
  P(c, `M${r1(x - 2.4)} ${r1(y - 2.6)}a2.4 2.4 0 1 1 3.7 2q-1.3 0.9 -1.3 2.2M${r1(x)} ${r1(y + 4.4)}v0.9`);
/** 応答した機器は、線の色を c で変える */
const dev = (i: number, x: number, c: string): string =>
  [
    P('fs', `M${x - 7} 14h14v8h-14Z`) + P(c, `M${x - 4} 14v-4h8v4M${x - 4} 19h8`),
    P('fs', `M${x - 8} 9h16v11h-16Z`) + P(c, `M${x - 4} 23h8M${x} 20v3`),
    P('fs', `M${x - 6} 8h12v15h-12Z`) + P(c, `M${x - 2.5} 11v7M${x + 1} 11v7M${x + 3.5} 20h.01`),
    P('fs', `M${x - 7} 14v6a7 3 0 0 0 14 0v-6`) +
      P('fs', `M${x - 7} 14a7 3 0 1 0 14 0a7 3 0 1 0 -14 0Z`) +
      P('c t', `M${x - 3} 13L${x + 3} 15M${x + 3} 13L${x - 3} 15`),
  ][i];
const X = [50, 70, 90, 110];
/** 応答する機器の番号と、床の線の高さ */
const HIT = 2,
  B = 36;
const way = (i: number): XY[] => [
  [24, B],
  [X[i], B],
  [X[i], 28],
];
export function art(t: number): string {
  const u = mod(t + 1.42, loop),
    f = u / 1.5,
    back = (u - 2.2) / 1.5;
  let s =
    P('c', `M14 31V${B}H42${X.map((x) => `M${x} 33V24`).join('')}`) +
    P('fs', 'M42 33H118V40H42Z') +
    P('c t', 'M47 36.5h.01M51 36.5h.01');
  s +=
    P('fs', 'M4 14h20v13H4Z') +
    P('c', 'M1 31h26') +
    (u < 2.2 ? ask('s4', 14, 19.6) : P('s3', 'M9 20.5l3.6 3.6l7 -7.4'));
  X.forEach((x, i) => {
    s += dev(i, x, i === HIT && u > 1.5 && u < loop - 0.3 ? 's3' : 'c');
  });
  if (f < 1) {
    /* どの封筒も同じ速さで進み、着いた順に止まる */
    const d = f * 96;
    X.forEach((x, i) => {
      const p = run(way(i), d / (x - 14));
      if (i === 3 || d > x - 24) s += mail('s4', p[0], p[1], 0.9);
    });
  } else if (back > 0 && back < 1) {
    const p = run([...way(HIT)].reverse(), back);
    s += mail('s3', p[0], p[1], 1);
  }
  return s;
}
