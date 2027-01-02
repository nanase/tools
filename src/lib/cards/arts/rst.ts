/** 抵抗器: 電子が原子に当たりながら右から左へ進む。当たった原子は橙に光って揺れる */
import { gbDot, mod, P, r1 } from '../draw';
export const loop = 3;
type XY = readonly [number, number];
/** 抵抗器の輪郭。両端が太い */
const BODY =
  'M16 11Q16 6 22 6H30Q35 6 37 9H83Q85 6 90 6H98Q104 6 104 11V37Q104 42 98 42H90Q85 42 83 39H37Q35 42 30 42H22Q16 42 16 37Z';
/** 原子。3 段に並べる */
const ATOMS: readonly XY[] = [0, 1, 2].flatMap((j) =>
  Array.from({ length: 6 - (j % 2) }, (_, i): XY => [26 + i * 13.6 + (j % 2) * 6.8, 14 + j * 10]),
);
/** 電子の通り道。原子の脇で折れる */
const WAY: readonly XY[] = [
  [120, 24],
  [101, 24],
  [91, 20],
  [84, 28],
  [75, 20],
  [63, 29],
  [57, 19],
  [43, 28],
  [36, 19],
  [25, 25],
  [15, 24],
  [0, 24],
];
const LEN = WAY.slice(1).map((p, i) => Math.hypot(p[0] - WAY[i][0], p[1] - WAY[i][1])),
  ALL = LEN.reduce((s, v) => s + v, 0);
/** 電子の数と、原子の揺れの速さ [rad/s]。1 周で 19 回揺れて元に戻る */
const N = 4,
  SHAKE = (2 * Math.PI * 19) / loop;
const electron = (k: number, t: number): XY => {
  let s = ((k + mod(t / loop, 1)) / N) * ALL,
    i = 0;
  while (i < LEN.length - 1 && s > LEN[i]) s -= LEN[i++];
  const [p, q] = [WAY[i], WAY[i + 1]];
  return [p[0] + ((q[0] - p[0]) * s) / LEN[i], p[1] + ((q[1] - p[1]) * s) / LEN[i]];
};
export function art(t: number): string {
  const es = Array.from({ length: N }, (_, k) => electron(k, t));
  const atoms = ATOMS.map(([x, y]) => {
    /* 電子が近いほど強く光り、大きく揺れる */
    const h = Math.max(0, ...es.map(([X, Y]) => 1 - Math.max(0, Math.hypot(X - x, Y - y) - 5) / 4)),
      d = x + h * 0.9 * Math.sin(SHAKE * t + x),
      glow = h > 0 ? `<g opacity="${r1(Math.min(1, h) * 10) / 10}">${gbDot('ka', d, y, 3.1)}</g>` : '';
    return gbDot('fc', d, y, 3.1) + glow;
  });
  return (
    P('c', 'M0 24H16M104 24H120') +
    P('fa', BODY, ' opacity=".13"') +
    P('a', BODY) +
    atoms.join('') +
    es.map(([x, y]) => gbDot('hd', x, y, 3.4) + gbDot('fb', x, y, 2.5)).join('')
  );
}
