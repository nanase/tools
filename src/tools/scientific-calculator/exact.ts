/**
 * 丸めない値。有理数 × √s × π^k × e^j の項の和として持ち、表せなくなったら null にして近似（big.ts）へ任せる。
 * 項は s・k・j の組ごとに 1 つで、s は平方因子を持たない
 */
import { add as addB, type Big, big, div as divB, exp, isqrt, mul as mulB, pi, sqrt as sqrtB, ZERO as Z0 } from './big';

export interface Term {
  /** 係数 n / d。d は正で、約分してある */
  n: bigint;
  d: bigint;
  /** 根号の中 */
  s: bigint;
  /** π の指数・e の指数 */
  k: number;
  j: number;
}
export type Exact = readonly Term[];

/** これより桁の多い分子・分母と、これより多い項は持たない */
const DIGITS = 12000,
  BITS = BigInt(Math.ceil(DIGITS * Math.log2(10))),
  TERMS = 6;
const LIM = 1n << BITS;

export const gcd = (a: bigint, b: bigint): bigint => {
  let x = a < 0n ? -a : a,
    y = b < 0n ? -b : b;
  while (y) [x, y] = [y, x % y];
  return x;
};
const term = (n: bigint, d: bigint, s = 1n, k = 0, j = 0): Term => {
  const g = gcd(n, d),
    q = d < 0n ? -g : g;
  return q === 1n ? { n, d, s, k, j } : { n: n / q, d: d / q, s, k, j };
};
export const ZERO: Exact = [];
export const rat = (n: bigint, d = 1n): Exact => (n === 0n ? ZERO : [term(n, d)]);
export const PI: Exact = [term(1n, 1n, 1n, 1)];
export const EULER: Exact = [term(1n, 1n, 1n, 0, 1)];

/** 有理数なら、その項。0 は 0/1 */
export const asRat = (a: Exact): Term | null =>
  a.length === 0 ? term(0n, 1n) : a.length === 1 && a[0].s === 1n && !a[0].k && !a[0].j ? a[0] : null;
export const asInt = (a: Exact): bigint | null => {
  const r = asRat(a);
  return r && r.d === 1n ? r.n : null;
};

/** 同じ形の項をまとめ、大きすぎれば null */
function norm(ts: readonly Term[]): Exact | null {
  const m = new Map<string, Term>();
  for (const t of ts) {
    const id = `${t.s},${t.k},${t.j}`,
      o = m.get(id);
    m.set(id, o ? term(o.n * t.d + t.n * o.d, o.d * t.d, t.s, t.k, t.j) : t);
  }
  const out = [...m.values()].filter((t) => t.n !== 0n);
  if (out.length > TERMS) return null;
  for (const t of out) if (t.n >= LIM || t.n <= -LIM || t.d >= LIM) return null;
  return out.sort((a, b) => b.k - a.k || b.j - a.j || (a.s < b.s ? -1 : a.s > b.s ? 1 : 0));
}
export const add = (a: Exact, b: Exact): Exact | null => norm([...a, ...b]);
export const neg = (a: Exact): Exact => a.map((t) => ({ ...t, n: -t.n }));
const mul1 = (a: Term, b: Term): Term => {
  const g = gcd(a.s, b.s);
  return term(a.n * b.n * g, a.d * b.d, (a.s / g) * (b.s / g), a.k + b.k, a.j + b.j);
};
export const mul = (a: Exact, b: Exact): Exact | null => norm(a.flatMap((x) => b.map((y) => mul1(x, y))));
/** 逆数。2 項の根号の和までは有理化する。a は 0 でない */
export function inv(a: Exact): Exact | null {
  if (a.length === 1) {
    const { n, d, s, k, j } = a[0];
    return norm([term(d, n * s, s, -k, -j)]);
  }
  if (a.length !== 2 || a.some((t) => t.k || t.j)) return null;
  const c: Exact = [a[0], neg([a[1]])[0]],
    q = mul(a, c),
    r = q && asRat(q);
  return r?.n ? mul(c, rat(r.d, r.n)) : null;
}
/** 自然数 v を p² × s に分け、[p, s] を返す。大きくて分けきれなければ null */
function square(v: bigint): [bigint, bigint] | null {
  const r = isqrt(v);
  if (r * r === v) return [r, 1n];
  if (v > 10n ** 15n) return null;
  let p = 1n,
    s = 1n,
    q = v;
  /* 残りの立方根まで割れば、あとは平方数か、平方因子を持たない数 */
  for (let f = 2n; f * f * f <= q; f++) {
    while (q % (f * f) === 0n) {
      p *= f;
      q /= f * f;
    }
    if (q % f === 0n) {
      s *= f;
      q /= f;
    }
  }
  const t = isqrt(q);
  return t * t === q ? [p * t, s] : [p, s * q];
}
/** 正の有理数の平方根 */
export function sqrt(a: Exact): Exact | null {
  if (!a.length) return ZERO;
  const r = asRat(a);
  if (!r || r.n < 0n) return null;
  const q = square(r.n * r.d);
  return q && norm([term(q[0], r.d, q[1])]);
}
/** v の n 乗根が整数なら、その値。v は 0 以上 */
export function iroot(v: bigint, n: number): bigint | null {
  if (v < 2n) return v;
  if (n > 40000) return null;
  const N = BigInt(n);
  let hi = 1n << (BigInt(v.toString(2).length) / N + 1n),
    lo = 1n;
  while (lo < hi) {
    const m = (lo + hi + 1n) >> 1n;
    if (m ** N <= v) lo = m;
    else hi = m - 1n;
  }
  return lo ** N === v ? lo : null;
}
/** 整数乗。a は 0 でない */
export function pow(a: Exact, n: bigint): Exact | null {
  if (n === 0n) return rat(1n);
  if (n < 0n) {
    const v = pow(a, -n);
    return v && inv(v);
  }
  if (a.length > 1 && n > 200n) return null;
  if (a.length === 1) {
    const t = a[0],
      bits = Math.max(t.n.toString(2).length, t.d.toString(2).length, t.s.toString(2).length) - 1;
    if (n > 1000000n || BigInt(bits) * n > BITS) return null;
    const h = n / 2n;
    return norm([term(t.n ** n * t.s ** h, t.d ** n, n % 2n ? t.s : 1n, t.k * Number(n), t.j * Number(n))]);
  }
  let r: Exact | null = rat(1n),
    b: Exact | null = a;
  for (let q = n; q; q >>= 1n) {
    if (!b || !r) return null;
    if (q & 1n) r = mul(r, b);
    if (q > 1n) b = mul(b, b);
  }
  return r;
}
export const same = (a: Exact, b: Exact): boolean =>
  a.length === b.length &&
  a.every((t, i) => t.n === b[i].n && t.d === b[i].d && t.s === b[i].s && t.k === b[i].k && t.j === b[i].j);

export function toBig(a: Exact, P: number): Big {
  let r = Z0;
  const Q = P + 8;
  for (const t of a) {
    let v = divB(big(t.n), big(t.d), Q);
    if (t.s !== 1n) v = mulB(v, sqrtB(big(t.s), Q), Q);
    if (t.k) {
      const p = powB(pi(Q + 12), Math.abs(t.k), Q);
      v = t.k > 0 ? mulB(v, p, Q) : divB(v, p, Q);
    }
    if (t.j) v = mulB(v, exp(big(BigInt(t.j)), Q), Q);
    r = addB(r, v, Q);
  }
  return r;
}
/** a^n。n は 1 以上の整数 */
function powB(a: Big, n: number, P: number): Big {
  let r = big(1n),
    b = a;
  for (let q = n; q > 0; q = Math.floor(q / 2)) {
    if (q % 2) r = mulB(r, b, P + 10);
    if (q > 1) b = mulB(b, b, P + 10);
  }
  return r;
}
