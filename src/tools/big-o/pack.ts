/** 式の保存。木を JSON の配列にし、読むときは壊れた値や大きすぎる値を捨てる */
import { add, alpha, div, type E, fact, hole, log, logb, lstar, mul, N, num, pow, sqrt } from './expr';

type Packed = string | number | readonly [string, ...Packed[]];

const ONE = { log, sqrt, fact, lstar, alpha } as const;
const TWO = { pow, div, logb } as const;
const MANY = { add, mul } as const;
/** 読み込む式の部品の数の上限 */
const SIZE = 2000;

export function pack(e: E): Packed {
  switch (e.t) {
    case 'hole':
    case 'n':
      return e.t;
    case 'num':
      return e.v;
    case 'add':
    case 'mul':
      return [e.t, ...e.a.map(pack)];
    case 'pow':
      return [e.t, pack(e.b), pack(e.e)];
    case 'div':
      return [e.t, pack(e.p), pack(e.q)];
    case 'logb':
      return [e.t, pack(e.b), pack(e.x)];
    default:
      return [e.t, pack(e.x)];
  }
}

/** 保存した値を式にする。読めなければ null */
export function unpack(v: unknown): E | null {
  let left = SIZE;
  const read = (q: unknown): E | null => {
    if (--left < 0) return null;
    if (q === 'n') return N();
    if (q === 'hole') return hole();
    if (typeof q === 'number') return Number.isFinite(q) && q > 0 ? num(q) : null;
    if (!Array.isArray(q)) return null;
    const [t, ...rest] = q as unknown[],
      a: E[] = [];
    for (const c of rest) {
      const x = read(c);
      if (!x) return null;
      a.push(x);
    }
    if (typeof t !== 'string') return null;
    if (Object.hasOwn(ONE, t) && a.length === 1) return ONE[t as keyof typeof ONE](a[0]);
    if (Object.hasOwn(TWO, t) && a.length === 2) return TWO[t as keyof typeof TWO](a[0], a[1]);
    if (Object.hasOwn(MANY, t) && a.length > 1) return MANY[t as keyof typeof MANY](...a);
    return null;
  };
  return read(v);
}
