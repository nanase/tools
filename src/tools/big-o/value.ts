/** 式の値。n! や 2ⁿ が桁あふれしないように、すべて常用対数で計算する */
import { type E, hasN } from './expr';

const LN10 = Math.LN10,
  L2 = Math.log10(2);
/** log10 Γ(x+1) */
function lfact(x: number): number {
  if (x === Infinity) return Infinity;
  if (x > 1e15) return x * (Math.log10(x) - 1 / LN10);
  let s = 0;
  while (x < 12) {
    x += 1;
    s -= Math.log10(x);
  }
  return s + ((x + 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + 1 / (12 * x) - 1 / (360 * x ** 3)) / LN10;
}
/** 反復対数: 1 以下になるまで log を取る回数 */
function iter(L: number): number {
  if (L <= 0) return 0;
  if (L === Infinity) return Infinity;
  let k = 1;
  for (let v = L / L2; v > 1; v = Math.log2(v)) k++;
  return k;
}
/** 逆アッカーマン関数: A(k, k) が値以上になる最小の k（1 以上）。A(1,1) = 3、A(2,2) = 7、A(3,3) = 61 で、A(4,4) は届かない大きさ */
const inv = (L: number): number =>
  L <= Math.log10(3) + 1e-12 ? 1 : L <= Math.log10(7) + 1e-12 ? 2 : L <= Math.log10(61) + 1e-12 ? 3 : 4;
/** 大きな n で 1 を超えて増えるか */
const growing = new WeakMap<E, boolean>();
function grows(e: E): boolean {
  let g = growing.get(e);
  if (g === undefined) {
    g = lval(e, 300) > 0;
    growing.set(e, g);
  }
  return g;
}
/** 式の値の常用対数。ln は n の常用対数。0 は −∞、空きがあれば NaN */
export function lval(e: E, ln: number): number {
  switch (e.t) {
    case 'hole':
      return Number.NaN;
    case 'n':
      return ln;
    case 'num':
      return Math.log10(e.v);
    case 'mul': {
      const v = e.a.map((c) => lval(c, ln));
      return v.includes(-Infinity) ? -Infinity : v.reduce((p, c) => p + c, 0);
    }
    case 'add': {
      const v = e.a.map((c) => lval(c, ln));
      if (v.some(Number.isNaN)) return Number.NaN;
      const m = Math.max(...v);
      return Math.abs(m) === Infinity ? m : m + Math.log10(v.reduce((p, c) => p + 10 ** (c - m), 0));
    }
    case 'pow': {
      const b = lval(e.b, ln),
        k = 10 ** lval(e.e, ln);
      if (k === 0 || b === 0) return 0;
      return b * k;
    }
    case 'log': {
      const x = lval(e.x, ln);
      return x > 0 ? Math.log10(x / L2) : Number.isNaN(x) ? x : -Infinity;
    }
    case 'logb': {
      const x = lval(e.x, ln),
        b = lval(e.b, ln);
      if (Number.isNaN(x) || Number.isNaN(b)) return Number.NaN;
      return x > 0 && b > 0 ? Math.log10(x / b) : -Infinity;
    }
    case 'div': {
      const p = lval(e.p, ln),
        q = lval(e.q, ln);
      if (Number.isNaN(p) || Number.isNaN(q)) return Number.NaN;
      /* n が小さく分母が 1 に届かない所は 1 とみなす（log n で割ったときに発散させない） */
      const d = hasN(e.q) && grows(e.q) ? Math.max(q, 0) : q;
      return p === -Infinity || d === Infinity ? -Infinity : p - d;
    }
    case 'lstar': {
      const x = lval(e.x, ln);
      return Number.isNaN(x) ? x : Math.log10(iter(x));
    }
    case 'alpha': {
      const x = lval(e.x, ln);
      return Number.isNaN(x) ? x : Math.log10(inv(x));
    }
    case 'sqrt':
      return lval(e.x, ln) / 2;
    case 'fact':
      return lfact(10 ** lval(e.x, ln));
  }
}

/** 大きな n でどちらが速く増えるか。正なら a */
export function cmp(a: E, b: E): number {
  let r = 0;
  for (const ln of [0.6, 1, 1.5, 2, 3, 4, 6, 12, 40, 300, 1e6, 1e15, 1e300]) {
    const x = lval(a, ln),
      y = lval(b, ln);
    if (Number.isNaN(x) || Number.isNaN(y)) break;
    if (x === Infinity || y === Infinity) {
      if (x !== y) return x > y ? 1 : -1;
      break;
    }
    /* n が小さい所では、値が 0（対数は −∞）の式もある */
    if (x === y) continue;
    const d = x - y;
    if (Math.abs(d) === Infinity || Math.abs(d) > 1e-11 * Math.max(Math.abs(x), Math.abs(y)) + 1e-9) r = d;
  }
  return Math.sign(r);
}
