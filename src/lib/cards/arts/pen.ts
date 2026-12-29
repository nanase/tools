/** ボールペン: ペンが、輪の続く線を紙に書いていく */
import { mod, P, pl, r1, TAU } from '../draw';
export const loop = 4;
/** 書く輪の数と、t = 0 でどこまで書いてあるか */
const TURNS = 6,
  FIRST = 0.62;
/** 輪 a 個ぶん書いたときのペン先の位置 */
const at = (a: number): [number, number] => [
  10 + a * 8.2 - 5.58 * Math.sin(a * TAU),
  31 - 4.3 * (1 - Math.cos(a * TAU)),
];
/** ペンの向き（先端から手元へ） */
const U = 0.62,
  V = -0.78;

export function art(t: number): string {
  const end = mod(t / loop + FIRST, 1) * TURNS,
    line: [number, number][] = [];
  for (let a = 0; a < end; a += 0.02) line.push(at(a));
  const [x, y] = at(end);
  line.push([x, y]);
  /* u はペンに沿う位置、v は横のずれ */
  const p = (u: number, v: number): string => `${r1(x + u * U - v * V)} ${r1(y + u * V + v * U)}`,
    side = (...q: [number, number][]): string =>
      `M${[...q.map(([u, v]) => p(u, -v)), ...q.reverse().map(([u, v]) => p(u, v))].join('L')}Z`;
  return (
    P('c t', 'M4 38.5H116M4 14H116', ' opacity=".4"') +
    P('b', pl(line), ' style="stroke-width:2.6"') +
    P('fc', side([0, 0.7], [4.5, 1.3], [4.5, 2.2], [12, 4.4])) +
    P('fs', side([12, 5], [60, 5.6])) +
    P('c t', [15, 18, 21, 24].map((u) => `M${p(u, -5)}L${p(u, 5)}`).join(''))
  );
}
