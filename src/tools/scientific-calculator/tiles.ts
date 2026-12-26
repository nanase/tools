/** 式にはめる部品と、キーボードで打つ名前 */
import { CONSTS } from './consts';
import { type Held, type Piece, WRAP } from './edit';
import { cst, dig, type Fn, fact, fn, type Item, num, op, row } from './rows';

export interface Tile extends Piece {
  k: string;
  /** 部品の見た目 */
  h: string;
  /** 日本語の名前 */
  nm: string;
  c: 'op' | 'post' | 'val';
  /** キーボードで打つ名前 */
  w?: readonly string[];
}
const E = '<i class="sci-e"></i>',
  S = '<sup><i class="sci-e"></i></sup>';
const val = (k: string, h: string, nm: string, make: () => Item[], w?: readonly string[]): Tile => ({
  k,
  h,
  nm,
  c: 'val',
  make,
  w,
});
const f1 = (f: Fn, h: string, nm: string, ...w: string[]): Tile => ({
  k: f,
  h,
  nm,
  c: 'val',
  make: () => [fn(f)],
  wrap: WRAP[f] ?? 0,
  w: f === 'frac' || f === 'par' ? undefined : [f, ...w],
});
const rt = (h: string, n = ''): string => `<span class="sci-rt">${n && `<sup>${n}</sup>`}${h}</span>`;
const LIST: readonly Tile[] = [
  ...[...'0123456789'].map((c) => val(c, c, c, () => [dig(c)])),
  val('.', '.', '小数点', () => [dig('.')]),
  { k: '+', h: '+', nm: '足す', c: 'op', make: () => [op('+')] },
  { k: '-', h: '−', nm: '引く', c: 'op', make: () => [op('-')] },
  { k: '*', h: '×', nm: '掛ける', c: 'op', make: () => [op('*')] },
  { ...f1('frac', '÷', '割る'), k: 'div', w: undefined },
  f1('frac', `<span class="sci-tf">${E}<b></b>${E}</span>`, '分数'),
  f1('par', `(${E})`, '括弧'),
  { k: 'sq', h: `${E}<sup>2</sup>`, nm: '2 乗', c: 'post', make: () => [fn('sup', row(num('2')))] },
  { k: 'inv', h: `${E}<sup>−1</sup>`, nm: '逆数', c: 'post', make: () => [fn('sup', row([op('-'), dig('1')]))] },
  { k: 'pow', h: `${E}${S}`, nm: '累乗', c: 'post', make: () => [fn('sup')] },
  { k: 'fact', h: `${E}!`, nm: '階乗', c: 'post', make: () => [fact()] },
  f1('sqrt', rt(E), '平方根', 'sqrt'),
  f1('root', rt(E, '<i class="sci-e"></i>'), '累乗根', 'root'),
  { ...f1('root', rt(E, '3'), '立方根'), k: 'cbrt', make: () => [fn('root', row(num('3')))], w: ['cbrt'] },
  {
    k: 'x10',
    h: `×10${S}`,
    nm: '10 の累乗を掛ける',
    c: 'post',
    make: () => [op('*'), ...num('10'), fn('sup')],
  },
  { ...val('ex', `𝑒${S}`, 'e の累乗', () => [cst('e'), fn('sup')], ['exp']), wrap: 0 },
  { ...val('tenx', `10${S}`, '10 の累乗', () => [...num('10'), fn('sup')]), wrap: 0 },
  f1('sin', 'sin', '正弦'),
  f1('cos', 'cos', '余弦'),
  f1('tan', 'tan', '正接'),
  f1('asin', 'sin<sup>−1</sup>', '逆正弦', 'arcsin'),
  f1('acos', 'cos<sup>−1</sup>', '逆余弦', 'arccos'),
  f1('atan', 'tan<sup>−1</sup>', '逆正接', 'arctan'),
  f1('ln', 'ln', '自然対数'),
  f1('log', 'log<sub>10</sub>', '常用対数', 'log10', 'lg'),
  f1('logb', `log<sub>${E}</sub>`, '底を指定する対数'),
  f1('abs', `|${E}|`, '絶対値'),
  f1('npr', `<sub>${E}</sub>P<sub>${E}</sub>`, '順列'),
  f1('ncr', `<sub>${E}</sub>C<sub>${E}</sub>`, '組み合わせ'),
  f1('mod', 'mod', '割り算の余り'),
  f1('gcd', 'gcd', '最大公約数'),
  f1('lcm', 'lcm', '最小公倍数'),
  f1('sinh', 'sinh', '双曲線正弦'),
  f1('cosh', 'cosh', '双曲線余弦'),
  f1('tanh', 'tanh', '双曲線正接'),
  f1('asinh', 'sinh<sup>−1</sup>', '逆双曲線正弦', 'arsinh'),
  f1('acosh', 'cosh<sup>−1</sup>', '逆双曲線余弦', 'arcosh'),
  f1('atanh', 'tanh<sup>−1</sup>', '逆双曲線正接', 'artanh'),
  ...CONSTS.map((c) => val(`k:${c.k}`, c.h, c.nm, () => [cst(c.k)], [c.k === 'pi' ? 'pi' : c.k])),
];
export const TILES: ReadonlyMap<string, Tile> = new Map(LIST.map((t) => [t.k, t]));
export const tile = (k: string): Tile => {
  const t = TILES.get(k);
  if (!t) throw new Error(`部品がない: ${k}`);
  return t;
};
/** 打っている文字 w に当てはまる部品。ちょうど同じ名前を先に出す */
export function lookup(w: string): Tile[] {
  if (!w) return [];
  const hit = LIST.filter((t) => t.w?.some((q) => q.startsWith(w))),
    len = (t: Tile): number => Math.min(...(t.w ?? []).filter((q) => q.startsWith(w)).map((q) => q.length));
  return hit.sort((a, b) => len(a) - len(b)).slice(0, 6);
}
export const exact = (w: string): Tile | undefined => LIST.find((t) => t.w?.includes(w));
export const heldOf = (t: Tile): Held => ({ p: t, c: t.c });
