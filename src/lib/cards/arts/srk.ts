import { mod, P, pl, r1 } from '../draw';

export const loop = 5;
const G = 43,
  TOP = 5.5;
type P2 = [number, number];
/** 上りは放物線、下りはパラシュートでゆっくり風に流される。q は 0〜1 */
const at = (q: number): P2 => {
  if (q < 0.42) {
    const u = q / 0.42;
    return [22 + 30 * u, G - (G - TOP) * (1 - (1 - u) ** 2)];
  }
  if (q < 0.6) {
    const u = (q - 0.42) / 0.18;
    return [52 + 14 * u, TOP + 9 * u * u];
  }
  const u = (q - 0.6) / 0.4;
  return [66 + 14 * u + 14 * u * u, TOP + 9 + (G - 6 - TOP - 9) * u];
};
const LINE = Array.from({ length: 61 }, (_, i) => at(i / 60));
const CHUTE =
  P('hd', 'M-10 -12A10 9 0 0 1 10 -12z') +
  P('w2', 'M-9 -12A9 8 0 0 1 9 -12z') +
  P('ka', 'M-9 -12A9 8 0 0 1 -4.6 -18.9Q-3.6 -15 -3.4 -12zM9 -12A9 8 0 0 0 4.6 -18.9Q3.6 -15 3.4 -12z') +
  P('c t', 'M-9 -12L0 -3L9 -12M-3.4 -12L0 -3L3.4 -12') +
  P('w2', 'M-1.2 -3H1.2V5H-1.2z') +
  P('ka', 'M-1.2 3L-3 6H3L1.2 3z');
const UP =
  P('ka', 'M-1.6 2L-3.8 6.5H3.8L1.6 2z') +
  P('w2', 'M-1.6 6V-3H1.6V6z') +
  P('ka', 'M-1.6 -3Q-1.3 -6.5 0 -8Q1.3 -6.5 1.6 -3z');

/** 小型ロケット C: 高さの目盛りと飛んだ道筋、降りてくるパラシュート */
export const art = (t: number): string => {
  const q = mod(t / loop + 0.8, 1),
    [x, y] = at(q),
    [a, b] = at(Math.min(1, q + 0.01)),
    done = LINE.slice(0, Math.floor(q * 60) + 1),
    end = q > 0.94 ? (1 - q) / 0.06 : q < 0.04 ? q / 0.04 : 1;
  return (
    P('c t', `M8 4V${G}M${[0, 1, 2, 3, 4].map((i) => `8 ${r1(G - i * 9.4)}h${i % 2 ? 2.5 : 4}`).join('M')}`) +
    P('c', `M8 ${G}H116`) +
    P('b d', pl(LINE), ' opacity=".55"') +
    P('b w', pl([...done, [x, y]])) +
    `<g opacity="${r1(end * 10) / 10}" transform="translate(${r1(x)} ${r1(y)})${q < 0.6 ? ` rotate(${r1((Math.atan2(a - x, y - b) * 180) / Math.PI)})` : ''}">${q < 0.6 ? P('hl', 'M0 6V-7') + (q < 0.16 ? P('fa', 'M-1.3 6.5Q0 14 1.3 6.5z') : '') + UP : CHUTE}</g>`
  );
};
