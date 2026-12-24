/** モンティ・ホール問題: 左の 3 枚の扉で 1 回勝負するたびに、右の勝率の線が 1 つ進む。変える（青）は 2/3、変えない（黄）は 1/3 へ寄る */
import { ease, gbDot, mod, P, pl, r1 } from '../draw';

/** 正面を向いたヤギの顔。(x, y) が顔の中心、k が大きさ */
const goat = (x: number, y: number, k: number): string =>
  `<g transform="translate(${r1(x)} ${r1(y)}) scale(${k})">${
    P('c', 'M-1.600 -6C-1.800 -8.600 -3.400 -10.400 -5.800 -10.800M1.600 -6C1.800 -8.600 3.400 -10.400 5.800 -10.800') +
    P(
      'fs',
      'M-4 -3.800C-6 -5 -8.200 -4.200 -9.200 -2C-7.400 -1.200 -5.200 -1.400 -3.800 -2ZM4 -3.800C6 -5 8.200 -4.200 9.200 -2C7.400 -1.200 5.200 -1.400 3.800 -2Z',
    ) +
    P(
      'fs',
      'M-4.200 -3.600C-4.200 -7 4.200 -7 4.200 -3.600C4.200 -0.600 3 1.600 2.800 4C2.600 7 -2.600 7 -2.800 4C-3 1.600 -4.200 -0.600 -4.200 -3.600Z',
    ) +
    P('fc', 'M-1.500 6.300H1.500L0 9.800Z') +
    gbDot('fc', -2.1, -2, 0.85) +
    gbDot('fc', 2.1, -2, 0.85) +
    P('c t', 'M-1.200 3.600L0 4.600L1.200 3.600')
  }</g>`;
/** 正面から見た車。(x, y) が車体の中心、k が大きさ */
const car = (x: number, y: number, k: number): string =>
  `<g transform="translate(${r1(x)} ${r1(y)}) scale(${k})">${
    P('fc', 'M-7.800 4H-4.600V7.600H-7.800ZM4.600 4H7.800V7.600H4.600Z') +
    P('fs', 'M-6 -0.600L-4.200 -6H4.200L6 -0.600Z') +
    P('fr', 'M-8.400 1.200Q-8.400 -1 -6 -1H6Q8.400 -1 8.400 1.200V5H-8.400Z') +
    gbDot('hd', -5.4, 1.7, 1.3) +
    gbDot('hd', 5.4, 1.7, 1.3)
  }</g>`;
/** 扉 1 枚。左上 (x, y)・幅 w・高さ h。open は 0（閉）〜1（開）、mark は選んだ扉の色（a か b。なければ ''）、inner は中の絵 */
function door(x: number, y: number, w: number, h: number, open: number, mark: string, inner: string): string {
  const b = y + h,
    g = 1.5,
    c = Math.cos(open * 1.45),
    s = Math.sin(open * 1.45) * w * 0.16,
    l = x + g,
    e = l + (w - 2 * g) * c,
    leaf = `M${l} ${y + g}L${r1(e)} ${r1(y + g + s)}V${r1(b + s * 0.5)}L${l} ${b}Z`;
  let d = open > 0.02 ? P('hd', `M${x} ${y}H${x + w}V${b}H${x}Z`) + inner : '';
  d += P('hd', leaf);
  if (mark) d += `<g opacity=".4">${P(`f${mark}`, leaf)}</g>`;
  if (open > 0.02) d += P('c', leaf);
  if (c > 0.5) {
    const at = (u: number): number => r1(l + (e - l) * u);
    d +=
      P('c t', `M${at(0.2)} ${r1(y + h * 0.16 + s * 0.3)}H${at(0.8)}V${r1(y + h * 0.42)}H${at(0.2)}Z`) +
      gbDot('fc', at(0.82), y + h * 0.6, 1.2);
  }
  return d + P(mark ? `${mark} w` : 'c', `M${x} ${b}V${y}H${x + w}V${b}`);
}

/** 1 回の勝負の秒数。12 回で 1 周し、12 回目の終わりが止まった絵になる */
const ONE = 0.75;
/** 勝負ごとの [選んだ扉, 変える先の扉, 変えると当たるか] */
const GAMES: [number, number, boolean][] = [
  [1, 0, true],
  [2, 1, false],
  [0, 2, true],
  [2, 0, true],
  [1, 2, false],
  [0, 1, true],
  [1, 0, false],
  [2, 1, true],
  [0, 2, true],
  [1, 2, true],
  [2, 0, false],
  [0, 1, true],
];
const N = GAMES.length;
export const loop = N * ONE + 1.5;

const X = (i: number): number => 74 + (42 * i) / (N - 1),
  Y = (p: number): number => 43 - 38 * p;
const RATE = GAMES.map((_, i) => GAMES.slice(0, i + 1).filter((g) => g[2]).length / (i + 1));

/** 0〜v 回目までの線。v の端数は次の点へ向かう途中 */
const curve = (v: number, f: (p: number) => number): string => {
  const k = Math.floor(v),
    p: [number, number][] = [];
  for (let i = 0; i <= k; i++) p.push([X(i), Y(f(RATE[i]))]);
  if (v > k) {
    const a = v - k;
    p.push([X(v), Y(f(RATE[k] * (1 - a) + RATE[k + 1] * a))]);
  }
  return pl(p);
};

export function art(t: number): string {
  const u = mod(t, loop),
    /* 初めの 1.5 秒は止まった絵のまま。終わりに線が薄れ、1 回目から数え直す */
    s0 = u - 1.5,
    n = s0 < 0 ? N - 1 : Math.min(N - 1, Math.floor(s0 / ONE)),
    q = s0 < 0 ? 1 : s0 / ONE - n,
    shut = s0 < 0 ? ease((u - 1.2) / 0.3) : ease((q - 0.86) / 0.14) * (n < N - 1 ? 1 : 0),
    op = s0 < 0 ? 1 - shut : Math.min(ease(q / 0.4), 1 - shut),
    v = s0 < 0 ? N - 1 : Math.max(0, n - 1 + ease((q - 0.3) / 0.4)),
    fade = s0 < 0 ? 1 - shut : n === 0 ? ease((q - 0.3) / 0.4) : 1,
    [first, to, win] = GAMES[n];
  let s = '';
  for (let i = 0; i < 3; i++) {
    const x = 3 + 21 * i,
      prize = i === (win ? to : first);
    s += door(
      x,
      9,
      17,
      32,
      i === first ? 0 : op,
      i === first ? 'a' : i === to ? 'b' : '',
      prize ? car(x + 10.1, 34.4, 0.72) : goat(x + 10.1, 29, 0.66),
    );
  }
  s +=
    P('c', 'M1 41H64M71 3V45H118') +
    P('b t d', `M74 ${Y(2 / 3).toFixed(1)}H116`) +
    P('a t d', `M74 ${Y(1 / 3).toFixed(1)}H116`);
  return `${s}<g opacity="${fade.toFixed(2)}">${P(
    'a w',
    curve(v, (p) => 1 - p),
  )}${P(
    'b w',
    curve(v, (p) => p),
  )}</g>`;
}
