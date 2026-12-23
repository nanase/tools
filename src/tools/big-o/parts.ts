/** よく見かける式と、式にはめる部品 */
import { add, alpha, div, type E, fact, hole, log, logb, lstar, mul, N, num, pow, sqrt } from './expr';

/** よく見かける式。増え方の遅い順に並べる */
export const PRESETS: readonly { k: string; nm: string; make: () => E }[] = [
  { k: '1', nm: '定数', make: () => num(1) },
  { k: 'log', nm: '対数', make: () => log(N()) },
  { k: 'sqrt', nm: '平方根', make: () => sqrt(N()) },
  { k: 'n', nm: '線形', make: () => N() },
  { k: 'nlog', nm: '準線形', make: () => mul(N(), log(N())) },
  { k: 'n2', nm: '二乗', make: () => pow(N(), num(2)) },
  { k: 'n3', nm: '三乗', make: () => pow(N(), num(3)) },
  { k: '2n', nm: '指数', make: () => pow(num(2), N()) },
  { k: 'fact', nm: '階乗', make: () => fact(N()) },
];

/** はめ込む部品。w は中に空きがあり、ほかの部品を包めるもの */
export interface Tile {
  k: string;
  h: string;
  nm: string;
  w?: boolean;
  make: () => E;
}
const B = '<i class="bo-e"></i>';
const lit = (v: number, h = String(v)): Tile => ({ k: String(v), h, nm: h, make: () => num(v) });
export const TILES: readonly { nm: string; t: readonly Tile[] }[] = [
  {
    nm: '文字と数',
    t: [
      { k: 'n', h: '𝑛', nm: 'n', make: N },
      ...[1, 2, 3].map((v) => lit(v)),
      /* はめるとすぐ数字の入力に移る */
      { k: 'num', h: `<span class="bo-any">0.0</span>`, nm: '好きな数', make: () => num(1) },
    ],
  },
  {
    nm: '記号',
    t: [
      { k: 'add', h: `${B}+${B}`, nm: '足し算', w: true, make: () => add(hole(), hole()) },
      { k: 'div', h: `${B}/${B}`, nm: '割り算', w: true, make: () => div(hole(), hole()) },
      { k: 'pow', h: `${B}<sup>${B}</sup>`, nm: '累乗', w: true, make: () => pow(hole(), hole()) },
      { k: 'sqrt', h: `<span class="bo-rt">${B}</span>`, nm: '平方根', w: true, make: () => sqrt(hole()) },
      { k: 'fact', h: `${B}!`, nm: '階乗', w: true, make: () => fact(hole()) },
    ],
  },
  {
    nm: '関数と定数',
    t: [
      { k: 'log', h: `log${B}`, nm: '対数', w: true, make: () => log(hole()) },
      { k: 'logb', h: `log<sub>${B}</sub>${B}`, nm: '底を選ぶ対数', w: true, make: () => logb(hole(), hole()) },
      { k: 'lstar', h: 'log*', nm: '反復対数', w: true, make: () => lstar(hole()) },
      { k: 'alpha', h: '𝛼', nm: '逆アッカーマン関数', w: true, make: () => alpha(hole()) },
      { k: 'e', h: '𝑒', nm: 'e', make: () => num(Math.E) },
    ],
  },
];
