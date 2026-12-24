/** フロッピーディスク: 左にディスク、右にその窓の中。磁化の向き（青緑の濃淡）が流れ、反転する所で信号に山か谷が出る */
import { gbDot, mod, P, pl, r1 } from '../draw';

type Pt = [number, number];
export const loop = 5;

/** 文字 F と D を MFM で記録したときの、反転する位置（ビットの半分を 1 とする）。1 はビットの中央、続く 0 は境目で反転する */
const HALVES = 32;
const FLIPS = (() => {
  const bits = [...'FD'].flatMap((c) => Array.from({ length: 8 }, (_, i) => (c.charCodeAt(0) >> (7 - i)) & 1));
  return bits.flatMap((b, i) => (b ? [2 * i + 1] : bits.at(i - 1) ? [] : [2 * i]));
})();

/** ディスク。寸法は mm で、原点が回転の中心、y の正が差し込む側 */
const DISK = (() => {
  const q = (p: Pt[]): string => `${pl(p.map(([x, y]) => [23 + x * 0.43, 24.8 - y * 0.43]))}Z`,
    rect = (x0: number, y0: number, x1: number, y1: number): string =>
      q([
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ]),
    body = q([
      [45, 43.5],
      [40, 48.5],
      [-45, 48.5],
      [-45, -45.5],
      [45, -45.5],
    ]),
    line = (y: number, w: number): string =>
      pl([
        [23 - w * 0.43, 24.8 - y * 0.43],
        [23 + w * 0.43, 24.8 - y * 0.43],
      ]);
  return (
    P('hd', body) +
    `<g opacity=".3">${P('fb', body)}</g>` +
    P('b', body) +
    P('fs', rect(-35, 19, 13.75, 48.5)) +
    P('fc', rect(-5, 23, 5, 44)) +
    P('fs', rect(-35, -45.5, 35, 8)) +
    P('kr', line(1, 35)) +
    P('c t', line(-14, 25) + line(-27, 25))
  );
})();

/** 窓の中の左右の端・1 目盛りの幅・ヘッドの位置 */
const X0 = 55,
  X1 = 117,
  W = 2.5,
  HEAD = 98;
export function art(t: number): string {
  const o = (mod(t, loop) / loop) * HALVES,
    n = FLIPS.length,
    /* 反転の位置を左から順に並べる。番号が偶数の反転から濃い色になる */
    flips: Pt[] = [];
  for (let c = -1; c < 3; c++)
    for (const [i, f] of FLIPS.entries()) flips.push([X0 + (f + HALVES * c - o) * W, c * n + i]);
  const bars = ['', ''];
  for (let i = 0; i + 1 < flips.length; i++) {
    const a = Math.max(X0, flips[i][0]),
      b = Math.min(X1, flips[i + 1][0]);
    if (b > a) bars[mod(flips[i][1], 2)] += `M${r1(a)} 3H${r1(b)}V22H${r1(a)}Z`;
  }
  const wave: Pt[] = [];
  for (let x = X0 + 1; x <= X1 - 1; x++) {
    let y = 0;
    for (const [e, k] of flips) if (Math.abs(e - x) < 14) y += (mod(k, 2) ? 1 : -1) / (1 + ((x - e) / 2) ** 2);
    wave.push([x, 36 + 7.5 * y]);
  }
  return (
    DISK +
    P('c t', `M27 6.500L${X0} 3M27 15L${X0} 45`) +
    P('kr', 'M19.500 5.500H26.500V15.500H19.500Z') +
    P('hd', `M${X0} 3H${X1}V45H${X0}Z`) +
    `<g opacity=".85">${P('fb', bars[0])}</g><g opacity=".2">${P('fb', bars[1])}</g>` +
    /* まだ読んでいない右側の信号は薄くする */
    P('a', pl(wave.filter(([x]) => x <= HEAD))) +
    `<g opacity=".25">${P('a', pl(wave.filter(([x]) => x >= HEAD)))}</g>` +
    P('c', `M${X0} 3H${X1}V45H${X0}ZM${X0} 22H${X1}`) +
    P('kr t', `M${HEAD} 28V45`) +
    P('ka', `M${HEAD} 21L${HEAD + 4} 28H${HEAD - 4}Z`) +
    gbDot('ka', HEAD, wave[HEAD - X0 - 1][1], 2.2)
  );
}
