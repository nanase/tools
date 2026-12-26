/** 構文木の値。できるだけ丸めない値（exact.ts）のまま進め、同じ式を 2 つ以上の桁数で計算して一致した桁だけを答えにする */

import type { Big } from './big';
import * as B from './big';
import { constOf } from './consts';
import type { Exact } from './exact';
import * as X from './exact';
import type { Ast } from './parse';

/** x があれば丸めていない値。b はいつも持つ */
export interface Val {
  x: Exact | null;
  b: Big;
}
type Why =
  | 'zero'
  | 'sqrt'
  | 'root'
  | 'log'
  | 'base'
  | 'tan'
  | 'asin'
  | 'acosh'
  | 'atanh'
  | 'fact'
  | 'factBig'
  | 'comb'
  | 'int'
  | 'pow0'
  | 'powNeg'
  | 'big'
  | 'dot'
  | 'name'
  | 'digits';
export const WHY: Record<Why, string> = {
  zero: '0 では割れません。',
  sqrt: '負の数の平方根は実数の範囲で計算できません。',
  root: '負の数の累乗根は、奇数乗根だけ計算できます。',
  log: '対数には正の数を入力してください。',
  base: '対数の底には 1 以外の正の数を入力してください。',
  tan: 'この角度の tan は定義されません。',
  asin: 'sin⁻¹ と cos⁻¹ には −1 以上 1 以下の数を入力してください。',
  acosh: 'cosh⁻¹ には 1 以上の数を入力してください。',
  atanh: 'tanh⁻¹ には −1 と 1 の間の数を入力してください。',
  fact: '階乗には 0 以上の整数を入力してください。',
  factBig: '階乗に入力できるのは 3000 までです。',
  comb: 'n には 0 以上の整数、r には 0 以上 n 以下の整数を入力してください。',
  int: '整数を入力してください。',
  pow0: '0 の 0 乗は定義されません。',
  powNeg: '負の数のこの累乗は実数の範囲で計算できません。',
  big: '数が大きすぎて計算できません。',
  dot: '小数点の位置を確認してください。',
  name: '使えない文字があります。',
  digits: '誤差が大きいため、答えを表示できません。',
};
export class CalcError extends Error {
  constructor(
    readonly why: Why,
    /** 間違いのある部品の id */
    readonly at: number,
  ) {
    super(WHY[why]);
  }
}

export interface Env {
  /** 三角関数の角度を度とみなす */
  deg: boolean;
  /** 文字の値 */
  vars?: ReadonlyMap<string, Val>;
  /** 丸めた値を、この桁数に落としてから使う */
  cut?: number;
}
/** 計算する桁数。前の 2 つで一致しない式だけ、桁を増やしてやり直す */
const LEVELS = [50, 80, 140, 260] as const;
/** 答えを控える桁数。前の答えを使い回す式でも桁が足りるようにする */
const KEEP = 140;
/** 一致していなければならない桁数 */
const NEED = 34;
/** 指数の上限 */
const EMAX = 1e9;
const FACT_MAX = 3000n;

const R1 = X.rat(1n);
/** sin 0°・15°…90° */
const r = (n: bigint, d: bigint, s: bigint): Exact => [{ n, d, s, k: 0, j: 0 }];
const plus = (a: Exact, b: Exact): Exact => X.add(a, b) as Exact;
const SIN: readonly Exact[] = [
  X.ZERO,
  plus(r(1n, 4n, 6n), r(-1n, 4n, 2n)),
  X.rat(1n, 2n),
  r(1n, 2n, 2n),
  r(1n, 2n, 3n),
  plus(r(1n, 4n, 6n), r(1n, 4n, 2n)),
  R1,
];
/** tan 0°・15°…75° */
const TAN: readonly Exact[] = [
  X.ZERO,
  plus(X.rat(2n), r(-1n, 1n, 3n)),
  r(1n, 3n, 3n),
  R1,
  r(1n, 1n, 3n),
  plus(X.rat(2n), r(1n, 1n, 3n)),
];
/** 15° の n 倍の sin */
function sin15(n: number): Exact {
  const q = ((n % 24) + 24) % 24,
    h = q % 12,
    v = SIN[h > 6 ? 12 - h : h];
  return q >= 12 ? X.neg(v) : v;
}
const D180 = X.rat(180n);

/** 「1.25」「6.02e23」を丸めない値にする */
export function literal(s: string): Exact {
  const [m, e = '0'] = s.split('e'),
    [a, b = ''] = m.split('.'),
    n = BigInt(a + b || '0'),
    k = Number(e) - b.length;
  return k >= 0 ? X.rat(n * B.p10(k)) : X.rat(n, B.p10(-k));
}

function run(root: Ast, env: Env, P: number): Val {
  const within = (b: Big, at: number): Big => {
    if (!B.isZero(b) && Math.abs(B.lead(b)) > EMAX) throw new CalcError('big', at);
    return b;
  };
  const ex = (x: Exact, at: number): Val => ({ x, b: within(X.toBig(x, P), at) });
  const ap = (b: Big, at: number): Val => ({ x: null, b: within(b, at) });
  /** 丸めない値が作れればそれを、作れなければ近似を使う */
  const both = (x: Exact | null, b: () => Big, at: number): Val => (x ? ex(x, at) : ap(b(), at));
  const isZero = (v: Val): boolean => (v.x ? !v.x.length : B.isZero(v.b));
  const sgn = (v: Val): number => (isZero(v) ? 0 : B.sign(v.b));
  /** 1 との差が小さい値でも桁が残る近似 */
  const fine = (v: Val): Big => {
    if (!v.x) return v.b;
    const d = X.add(v.x, X.rat(-1n));
    return d?.length ? X.toBig(v.x, P + Math.max(0, -B.lead(X.toBig(d, 20)))) : v.b;
  };
  /** 整数なら、その値。近似の値は、整数との差が計算の桁数に対して十分に小さいときだけ整数とみなす */
  const int = (v: Val): bigint | null => {
    if (v.x) return X.asInt(v.x);
    if (B.lead(v.b) > 30) return null;
    const n = B.nearest(v.b),
      d = B.sub(v.b, B.big(n), P);
    return B.isZero(d) || B.lead(d) < 20 - P ? n : null;
  };
  /** 度かラジアンの角度。15° の倍数なら n も返す */
  const turn = (v: Val): { n: number | null; rad: () => Big } => {
    const q = v.x && (env.deg ? X.asRat(v.x) : null);
    if (env.deg) {
      /* 360° で割った余りにしてから近似する */
      if (q) {
        const m = 360n * q.d,
          w = ((q.n % m) + m) % m,
          f = q.d === 1n && w % 15n === 0n;
        return {
          n: f ? Number(w / 15n) : null,
          rad: () => B.div(B.mul(X.toBig(X.rat(w, q.d), P + 6), B.pi(P + 6), P + 6), B.big(180n), P + 4),
        };
      }
      return { n: null, rad: () => B.div(B.mul(v.b, B.pi(P + 6), P + 6), B.big(180n), P + 4) };
    }
    if (v.x && !v.x.length) return { n: 0, rad: () => B.ZERO };
    const t = v.x?.length === 1 ? v.x[0] : null;
    if (t && t.k === 1 && !t.j && t.s === 1n) {
      const m = 2n * t.d,
        w = ((t.n % m) + m) % m,
        z = 12n * w;
      return {
        n: z % t.d === 0n ? Number(z / t.d) : null,
        rad: () => X.toBig([{ ...t, n: w }], P + 4),
      };
    }
    return { n: null, rad: () => (v.x ? X.toBig(v.x, P + Math.max(0, B.lead(v.b)) + 4) : v.b) };
  };
  /** 15° の n 倍を、今の角度の単位で返す */
  const back = (n: number, at: number): Val =>
    ex(env.deg ? X.rat(BigInt(15 * n)) : n ? [{ ...X.rat(BigInt(n), 12n)[0], k: 1 }] : X.ZERO, at);
  const angle = (b: Big, at: number): Val =>
    ap(env.deg ? B.div(B.mul(b, X.toBig(D180, 9), P + 4), B.pi(P + 4), P) : b, at);
  const known = (t: readonly Exact[], x: Exact | null): number | null => {
    if (!x) return null;
    const m = X.neg(x),
      i = t.findIndex((q) => X.same(q, x)),
      j = t.findIndex((q) => X.same(q, m));
    return i >= 0 ? i : j >= 0 ? -j : null;
  };
  const lnOf = (v: Val): Big => {
    /* 10 の累乗の近くでも桁を失わないよう、1 との差で桁を足す */
    return B.ln(fine(v), P + 4);
  };

  function power(a: Val, b: Val, at: number): Val {
    const n = int(b);
    if (isZero(a)) {
      if (isZero(b)) throw new CalcError('pow0', at);
      if (sgn(b) < 0) throw new CalcError('zero', at);
      return ex(X.ZERO, at);
    }
    if (n !== null) {
      const x = a.x && X.pow(a.x, n);
      if (x) return ex(x, at);
    }
    const q = b.x && X.asRat(b.x);
    let minus = false;
    if (sgn(a) < 0) {
      /* 分母が奇数の指数なら、奇数乗根として実数になる */
      if (n === null && !(q && q.d % 2n)) throw new CalcError('powNeg', at);
      minus = ((n ?? q?.n ?? 0n) & 1n) === 1n;
    }
    const m: Val = sgn(a) < 0 ? { x: a.x && X.neg(a.x), b: B.neg(a.b) } : a;
    let v: Val | null = null;
    if (q && q.d > 1n && q.d < 1000n && m.x) {
      const x = rootX(m.x, Number(q.d)),
        y = x && X.pow(x, q.n);
      if (y) v = ex(y, at);
    }
    if (!v) {
      const w = B.mul(lnOf(m), b.x ? X.toBig(b.x, P + 4) : b.b, P + 4);
      if (B.lead(w) > 9) {
        throw new CalcError('big', at);
      }
      v = ap(B.exp(w, P), at);
    }
    return minus ? { x: v.x && X.neg(v.x), b: B.neg(v.b) } : v;
  }
  /** 正の値の n 乗根 */
  function rootX(x: Exact, n: number): Exact | null {
    if (n === 1) return x;
    const t = X.asRat(x);
    if (!t) return null;
    const a = X.iroot(t.n, n),
      b = X.iroot(t.d, n);
    if (a !== null && b !== null) return X.rat(a, b);
    /* 偶数乗根は、半分の累乗根の平方根 */
    if (n % 2) return null;
    const h = rootX(x, n / 2);
    return h && X.sqrt(h);
  }
  function factorial(v: Val, at: number): bigint {
    const n = int(v);
    if (n === null || n < 0n) throw new CalcError('fact', at);
    if (n > FACT_MAX) throw new CalcError('factBig', at);
    return n;
  }
  /** a × (a + 1) × … × b */
  const range = (a: bigint, b: bigint): bigint => {
    if (a > b) return 1n;
    if (b - a < 8n) {
      let p = a;
      for (let i = a + 1n; i <= b; i++) p *= i;
      return p;
    }
    const m = (a + b) / 2n;
    return range(a, m) * range(m + 1n, b);
  };
  function func(f: string, a: readonly Val[], at: number): Val {
    const [u, w] = a,
      s = sgn(u);
    switch (f) {
      case 'par':
        return u;
      case 'abs':
        return s < 0 ? { x: u.x && X.neg(u.x), b: B.neg(u.b) } : u;
      case 'frac': {
        if (isZero(w)) throw new CalcError('zero', at);
        const i = u.x && w.x && X.inv(w.x);
        return both(i && u.x && X.mul(u.x, i), () => B.div(u.b, w.b, P), at);
      }
      case 'sqrt':
        if (s < 0) throw new CalcError('sqrt', at);
        return both(u.x && X.sqrt(u.x), () => B.sqrt(u.b, P), at);
      case 'root': {
        if (isZero(u)) throw new CalcError('zero', at);
        const i = u.x && X.inv(u.x),
          n = int(u);
        if (sgn(w) < 0 && !(n !== null && n % 2n)) throw new CalcError('root', at);
        return power(
          w,
          both(i, () => B.div(B.ONE, u.b, P), at),
          at,
        );
      }
      case 'sin':
      case 'cos': {
        const { n, rad } = turn(u);
        return n !== null ? ex(sin15(f === 'sin' ? n : n + 6), at) : ap(B.sincos(rad(), P)[f === 'sin' ? 0 : 1], at);
      }
      case 'tan': {
        const { n, rad } = turn(u);
        if (n !== null) {
          const h = n % 12;
          if (h === 6) throw new CalcError('tan', at);
          return ex(h > 6 ? X.neg(TAN[12 - h]) : TAN[h], at);
        }
        const [y, z] = B.sincos(rad(), P + 2);
        if (B.isZero(z)) throw new CalcError('tan', at);
        return ap(B.div(y, z, P), at);
      }
      case 'asin':
      case 'acos': {
        const k = known(SIN, u.x);
        if (k !== null) return back(f === 'asin' ? k : 6 - k, at);
        let d = B.mul(B.sub(B.ONE, fine(u), P + 4), B.add(B.ONE, fine(u), P + 4), P + 4);
        /* ちょうど ±1 になるはずの近似が、丸めで少しはみ出しただけのとき */
        if (!u.x && !B.isZero(d) && B.lead(d) < 8 - P) d = B.ZERO;
        if (B.sign(d) < 0) throw new CalcError('asin', at);
        const c = B.sqrt(d, P + 4);
        if (B.isZero(c)) return { x: null, b: back(f === 'asin' ? s * 6 : s < 0 ? 12 : 0, at).b };
        if (f === 'asin') {
          return angle(B.atan(B.div(u.b, c, P + 4), P + 4), at);
        }
        /* 2 atan(√(1 − x²) / (1 + x)) なら、x が 1 に近くても桁を失わない */
        return angle(B.mul(B.big(2n), B.atan(B.div(c, B.add(B.ONE, fine(u), P + 4), P + 4), P + 4), P + 4), at);
      }
      case 'atan': {
        const k = known(TAN, u.x);
        return k !== null ? back(k, at) : angle(B.atan(u.b, P + 4), at);
      }
      case 'sinh':
      case 'cosh':
      case 'tanh': {
        if (isZero(u)) return ex(f === 'cosh' ? R1 : X.ZERO, at);
        if (B.lead(u.b) > 9) {
          if (f === 'tanh') return ap(B.big(BigInt(s)), at);
          throw new CalcError('big', at);
        }
        if (f === 'cosh') return ap(B.div(B.add(B.exp(u.b, P + 4), B.exp(B.neg(u.b), P + 4), P + 4), B.big(2n), P), at);
        const p = B.expm1(u.b, P + 4),
          q = B.expm1(B.neg(u.b), P + 4),
          d = B.sub(p, q, P + 4);
        return ap(B.div(d, f === 'sinh' ? B.big(2n) : B.add(B.add(p, q, P + 4), B.big(2n), P + 4), P), at);
      }
      case 'asinh': {
        if (isZero(u)) return ex(X.ZERO, at);
        const Q = P + 6 + Math.max(0, -B.lead(u.b)),
          m = u.x ? X.toBig(u.x, Q) : u.b,
          v = B.absB(m);
        const z = B.ln(B.add(v, B.sqrt(B.add(B.mul(v, v, 2 * Q), B.ONE, 2 * Q), Q), Q), P + 2);
        return ap(s < 0 ? B.neg(z) : z, at);
      }
      case 'acosh': {
        const d = B.sub(fine(u), B.ONE, P + 6);
        if (B.sign(d) < 0) throw new CalcError('acosh', at);
        if (B.isZero(d)) return ap(B.ZERO, at);
        const Q = P + 6 + Math.max(0, -B.lead(d)),
          m = u.x ? X.toBig(u.x, Q) : u.b;
        return ap(B.ln(B.add(m, B.sqrt(B.sub(B.mul(m, m, 2 * Q), B.ONE, 2 * Q), Q), Q), P + 2), at);
      }
      case 'atanh': {
        if (isZero(u)) return ex(X.ZERO, at);
        const p = B.add(B.ONE, fine(u), P + 6 + Math.max(0, -B.lead(u.b))),
          q = B.sub(B.ONE, fine(u), P + 6 + Math.max(0, -B.lead(u.b)));
        if (B.sign(p) <= 0 || B.sign(q) <= 0) throw new CalcError('atanh', at);
        return ap(B.div(B.ln(B.div(p, q, P + 6 + Math.max(0, -B.lead(u.b))), P + 2), B.big(2n), P), at);
      }
      case 'ln': {
        if (s <= 0) throw new CalcError('log', at);
        const t = u.x?.length === 1 ? u.x[0] : null;
        if (t && t.n === 1n && t.d === 1n && t.s === 1n && !t.k) return ex(X.rat(BigInt(t.j)), at);
        return ap(lnOf(u), at);
      }
      case 'log':
        return logBase(ex(X.rat(10n), at), u, at);
      case 'logb':
        return logBase(u, w, at);
      case 'npr':
      case 'ncr': {
        const n = int(u);
        let k = int(w);
        if (n === null || k === null || n < 0n || k < 0n || k > n) throw new CalcError('comb', at);
        if (f === 'ncr' && k > n - k) k = n - k;
        if (k > FACT_MAX || BigInt(n.toString(2).length) * k > 39000n) throw new CalcError('big', at);
        const p = range(n - k + 1n, n);
        return ex(X.rat(f === 'npr' ? p : p / range(1n, k)), at);
      }
      case 'mod': {
        if (isZero(w)) throw new CalcError('zero', at);
        const a1 = u.x && X.asRat(u.x),
          b1 = w.x && X.asRat(w.x);
        if (a1 && b1) {
          const d = a1.d * b1.d,
            x = a1.n * b1.d,
            y = b1.n * a1.d,
            m = x % y;
          return ex(X.rat(m !== 0n && m < 0n !== y < 0n ? m + y : m, d), at);
        }
        const q = B.div(u.b, w.b, P);
        if (B.lead(q) > P - 10) throw new CalcError('big', at);
        /* 商が 0 に近いときは、符号だけで 0 か −1 に決まる */
        const n = B.sign(q) < 0 && B.lead(q) < -1 ? -1n : (int(ap(q, at)) ?? B.floor(q));
        return ap(B.sub(u.b, B.mul(B.big(n), w.b, 2 * P), P), at);
      }
      case 'gcd':
      case 'lcm': {
        const a1 = int(u),
          b1 = int(w);
        if (a1 === null || b1 === null) throw new CalcError('int', at);
        const g = X.gcd(a1, b1);
        if (f === 'gcd') return ex(X.rat(g), at);
        const l = g ? (a1 / g) * b1 : 0n;
        return ex(X.rat(l < 0n ? -l : l), at);
      }
      default:
        throw new CalcError('name', at);
    }
  }
  function logBase(b: Val, v: Val, at: number): Val {
    if (sgn(b) <= 0 || (b.x && X.same(b.x, R1))) throw new CalcError('base', at);
    if (sgn(v) <= 0) throw new CalcError('log', at);
    const d = lnOf(b);
    if (B.isZero(d)) throw new CalcError('base', at);
    const q = B.div(lnOf(v), d, P);
    /* log₂ 8 や log₈ 2 のように分数になるものは、累乗に戻して確かめてから丸めない値にする */
    if (b.x && v.x && X.asRat(b.x) && X.asRat(v.x) && B.lead(q) < 5)
      for (let m = 1n; m <= 12n; m++) {
        const n = B.nearest(B.mul(q, B.big(m), P)),
          e = B.sub(B.mul(q, B.big(m), P), B.big(n), P);
        if (!B.isZero(e) && B.lead(e) > 12 - P) continue;
        const l = X.pow(b.x, n),
          g = X.pow(v.x, m);
        if (l && g && X.same(l, g)) return ex(X.rat(n, m), at);
        break;
      }
    return ap(q, at);
  }

  function go(a: Ast): Val {
    switch (a.t) {
      case 'hole':
        throw new CalcError('name', a.at);
      case 'num':
        if (!/^(\d+\.?\d*|\.\d+)$/.test(a.s)) throw new CalcError('dot', a.at);
        return ex(literal(a.s), a.at);
      case 'k': {
        const v = env.vars?.get(a.k);
        if (v) return v.x ? ex(v.x, a.at) : { x: null, b: B.round(v.b, Math.min(P, env.cut ?? P)) };
        if (a.k === 'pi') return ex(X.PI, a.at);
        if (a.k === 'e') return ex(X.EULER, a.at);
        const c = constOf(a.k);
        if (!c?.v) throw new CalcError('name', a.at);
        return ex(literal(c.v), a.at);
      }
      case 'v':
        return a.v.x ? ex(a.v.x, a.at) : { x: null, b: B.round(a.v.b, Math.min(P, env.cut ?? P)) };
      case 'neg': {
        const v = go(a.x);
        return { x: v.x && X.neg(v.x), b: B.neg(v.b) };
      }
      case 'fact':
        return ex(X.rat(range(1n, factorial(go(a.x), a.at))), a.at);
      case 'fn':
        return func(a.f, a.a.map(go), a.at);
      case 'pow':
        return power(go(a.x), go(a.y), a.at);
      default: {
        const p = go(a.x),
          q = go(a.y);
        if (a.t === 'mul') return both(p.x && q.x && X.mul(p.x, q.x), () => B.mul(p.b, q.b, P), a.at);
        const z = a.t === 'sub' ? { x: q.x && X.neg(q.x), b: B.neg(q.b) } : q;
        return both(p.x && z.x && X.add(p.x, z.x), () => B.add(p.b, z.b, P), a.at);
      }
    }
  }
  return go(root);
}

/** 2 つの近似が一致している桁数 */
function agree(a: Big, b: Big): number {
  const d = B.sub(a, b, 260);
  return B.isZero(d) ? (B.isZero(a) ? 0 : KEEP) : B.isZero(b) ? 0 : B.lead(b) - B.lead(d);
}
/** 式の値。空きのある式は渡さない */
export function calc(a: Ast, env: Env): Val {
  /** 桁数ごとの値。計算できなかった桁数は null */
  const vs: (Val | null)[] = [];
  let err: CalcError | null = null;
  for (const P of LEVELS) {
    let v: Val | null = null;
    try {
      v = run(a, env, P);
    } catch (e) {
      /* 桁が足りずに範囲を外れただけかもしれないので、桁を増やしてもう一度確かめる */
      if (e instanceof CalcError) err = e;
      else if (e instanceof RangeError) err = new CalcError('big', a.at);
      else throw e;
    }
    if (v?.x) return { x: v.x, b: X.toBig(v.x, KEEP) };
    const p = vs[vs.length - 1];
    vs.push(v);
    if (p && v && agree(p.b, v.b) >= NEED) return P === LEVELS[1] ? run(a, env, KEEP) : v;
  }
  const last = vs[vs.length - 1];
  if (!last && err) throw err;
  /* 桁数を増やすたびに同じだけ小さくなるなら、打ち消し合って 0 になる式 */
  const lv = vs.map((v) => (!v || B.isZero(v.b) ? Number.NEGATIVE_INFINITY : B.lead(v.b)));
  if (lv.every((q, i) => !i || q === Number.NEGATIVE_INFINITY || q <= lv[i - 1] - (LEVELS[i] - LEVELS[i - 1]) + 10))
    return { x: null, b: B.ZERO };
  throw new CalcError('digits', a.at);
}
