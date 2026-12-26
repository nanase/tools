/** 図のための速い計算。構文木を、倍精度で値を返す関数に直す。計算できない所は NaN を返す。答えの表示には使わない */
import type { Val } from './calc';
import { constOf } from './consts';
import { type Ast, kids } from './parse';

export type Num = () => number;
interface FastEnv {
  deg: boolean;
  /** 名前の値 */
  name(k: string): Num | undefined;
  /** 部品 at の数を、f の値に置き換える */
  swap?: { at: number; f: Num };
}
export const numOf = (v: Val): number => Number(`${v.b.m}e${v.b.e}`);

const whole = (x: number): boolean =>
  Number.isInteger(x) || Math.abs(x - Math.round(x)) < 1e-9 * Math.max(1, Math.abs(x));
const fact = (x: number): number => {
  if (!whole(x) || x < 0) return Number.NaN;
  let p = 1;
  for (let i = Math.round(x); i > 1 && p < Number.POSITIVE_INFINITY; i--) p *= i;
  return p;
};
/** n から下へ k 個の数を掛ける。組み合わせなら 1〜k で割りながら進む */
const fall = (n: number, k: number, div: boolean): number => {
  if (!whole(n) || !whole(k) || k < 0 || k > n) return Number.NaN;
  let p = 1;
  for (let i = 0; i < Math.round(k) && p < Number.POSITIVE_INFINITY; i++) p *= (n - i) / (div ? i + 1 : 1);
  return div ? Math.round(p) : p;
};
const gcd = (a: number, b: number): number => {
  if (!whole(a) || !whole(b)) return Number.NaN;
  let x = Math.abs(Math.round(a)),
    y = Math.abs(Math.round(b));
  while (y) [x, y] = [y, x % y];
  return x;
};
/** 負の数の累乗は、指数の分母が奇数なら実数になる */
function power(x: number, y: number): number {
  if (x === 0 && y === 0) return Number.NaN;
  if (x >= 0 || whole(y)) return x ** y;
  for (let d = 3; d < 100; d += 2) {
    const n = Math.round(y * d);
    if (Math.abs(y * d - n) < 1e-9) return (n % 2 ? -1 : 1) * (-x) ** y;
  }
  return Number.NaN;
}
const pos = (x: number, f: (x: number) => number): number => (x > 0 ? f(x) : Number.NaN);

export function compile(a: Ast, env: FastEnv): Num {
  if (env.swap && a.at === env.swap.at && (a.t === 'num' || a.t === 'v')) return env.swap.f;
  switch (a.t) {
    case 'hole':
      return () => Number.NaN;
    case 'num': {
      const v = Number(a.s);
      return () => v;
    }
    case 'v': {
      const v = numOf(a.v);
      return () => v;
    }
    case 'k': {
      const f = env.name(a.k),
        v = a.k === 'pi' ? Math.PI : a.k === 'e' ? Math.E : Number(constOf(a.k)?.v ?? Number.NaN);
      return f ?? (() => v);
    }
    case 'neg':
    case 'fact': {
      const x = compile(a.x, env);
      return a.t === 'neg' ? () => -x() : () => fact(x());
    }
    case 'add':
    case 'sub':
    case 'mul':
    case 'pow': {
      const x = compile(a.x, env),
        y = compile(a.y, env);
      return a.t === 'add'
        ? () => x() + y()
        : a.t === 'sub'
          ? () => x() - y()
          : a.t === 'mul'
            ? () => x() * y()
            : () => power(x(), y());
    }
    case 'fn': {
      const [x, y] = a.a.map((q) => compile(q, env)),
        k = env.deg ? Math.PI / 180 : 1;
      switch (a.f) {
        case 'frac':
          return () => {
            const d = y();
            return d ? x() / d : Number.NaN;
          };
        case 'sup':
        case 'par':
          return x;
        case 'root':
          return () => {
            const n = x();
            return n ? power(y(), 1 / n) : Number.NaN;
          };
        case 'logb':
          return () => {
            const b = x();
            return b > 0 && b !== 1 ? pos(y(), Math.log) / Math.log(b) : Number.NaN;
          };
        case 'npr':
        case 'ncr':
          return () => fall(x(), y(), a.f === 'ncr');
        case 'mod':
          return () => {
            const u = x(),
              w = y();
            return w ? u - w * Math.floor(u / w) : Number.NaN;
          };
        case 'gcd':
          return () => gcd(x(), y());
        case 'lcm':
          return () => {
            const u = x(),
              w = y(),
              g = gcd(u, w);
            return g ? Math.abs(u * w) / g : g;
          };
        case 'sin':
        case 'cos':
          return () => Math[a.f as 'sin'](x() * k);
        case 'tan':
          return () => {
            const u = x() * k;
            return Math.abs(Math.cos(u)) < 1e-14 ? Number.NaN : Math.tan(u);
          };
        case 'asin':
        case 'acos':
        case 'atan':
          return () => Math[a.f as 'asin'](x()) / k;
        case 'ln':
          return () => pos(x(), Math.log);
        case 'log':
          return () => pos(x(), Math.log10);
        default: {
          const f = Math[a.f as 'sqrt'];
          return () => f(x());
        }
      }
    }
  }
}
/** 部品 at か名前 k の数が、整数だけを受け取る計算の中にあるか */
export function whole1(a: Ast, hit: (a: Ast) => boolean, inside = false): boolean {
  if (hit(a)) return inside;
  const q = inside || a.t === 'fact' || (a.t === 'fn' && /^(npr|ncr|gcd|lcm)$/.test(a.f));
  return kids(a).some((c) => whole1(c, hit, q));
}
