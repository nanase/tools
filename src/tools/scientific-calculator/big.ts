/** 10 進の多倍長の数。m × 10^e を表し、演算ごとに有効 P 桁へ丸める。関数は P 桁より数桁多く計算してから丸める */

export interface Big {
  m: bigint;
  e: number;
}
export const big = (m: bigint, e = 0): Big => (m === 0n ? ZERO : { m, e });
export const ZERO: Big = { m: 0n, e: 0 };
export const ONE: Big = { m: 1n, e: 0 };

const POW: bigint[] = [1n];
/** 10^n */
export const p10 = (n: number): bigint => {
  if (n > 4000) return 10n ** BigInt(n);
  while (POW.length <= n) POW.push(POW[POW.length - 1] * 10n);
  return POW[n];
};
const abs = (v: bigint): bigint => (v < 0n ? -v : v);
/** 桁数 */
export const len = (m: bigint): number => abs(m).toString().length;
/** 四捨五入の割り算。d は正 */
function divR(a: bigint, d: bigint): bigint {
  const h = (abs(a) * 2n + d) / (d * 2n);
  return a < 0n ? -h : h;
}
export function round(a: Big, P: number): Big {
  const n = len(a.m) - P;
  return n > 0 ? big(divR(a.m, p10(n)), a.e + n) : a;
}
/** 先頭の桁の位。|a| は 10^lead 以上、10^(lead + 1) 未満 */
export const lead = (a: Big): number => len(a.m) - 1 + a.e;
export const isZero = (a: Big): boolean => a.m === 0n;
export const sign = (a: Big): number => (a.m > 0n ? 1 : a.m < 0n ? -1 : 0);
export const neg = (a: Big): Big => big(-a.m, a.e);
export const absB = (a: Big): Big => big(abs(a.m), a.e);

export function add(a: Big, b: Big, P: number): Big {
  if (isZero(a)) return round(b, P);
  if (isZero(b)) return round(a, P);
  /* 桁が離れすぎて結果に響かない小さいほうは捨てる */
  if (lead(a) - lead(b) > 2 * P + 5) return round(a, P);
  if (lead(b) - lead(a) > 2 * P + 5) return round(b, P);
  const e = Math.min(a.e, b.e);
  return round(big(a.m * p10(a.e - e) + b.m * p10(b.e - e), e), P);
}
export const sub = (a: Big, b: Big, P: number): Big => add(a, neg(b), P);
export const mul = (a: Big, b: Big, P: number): Big => round(big(a.m * b.m, a.e + b.e), P);
export function div(a: Big, b: Big, P: number): Big {
  if (isZero(a)) return ZERO;
  const k = Math.max(0, P + 2 + len(b.m) - len(a.m)),
    s = b.m < 0n ? -1n : 1n;
  return round(big(divR(a.m * p10(k) * s, b.m * s), a.e - b.e - k), P);
}
export const cmp = (a: Big, b: Big): number => {
  if (sign(a) !== sign(b)) return sign(a) - sign(b);
  if (isZero(a)) return 0;
  if (lead(a) !== lead(b)) return Math.sign(lead(a) - lead(b)) * sign(a);
  const e = Math.min(a.e, b.e),
    x = a.m * p10(a.e - e),
    y = b.m * p10(b.e - e);
  return x > y ? 1 : x < y ? -1 : 0;
};
export function isqrt(v: bigint): bigint {
  if (v < 2n) return v;
  let x = 1n << BigInt((v.toString(2).length + 1) >> 1);
  for (;;) {
    const y = (x + v / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}
export function sqrt(a: Big, P: number): Big {
  if (isZero(a)) return ZERO;
  let k = Math.max(0, 2 * (P + 3) - len(a.m));
  if ((a.e - k) % 2) k++;
  return round(big(isqrt(a.m * p10(k)), (a.e - k) / 2), P);
}
/** 0 に近いほうへ切り捨てず、小さいほうへ切り捨てた整数 */
export function floor(a: Big): bigint {
  if (a.e >= 0) return a.m * p10(a.e);
  const d = p10(-a.e),
    q = a.m / d;
  return a.m < 0n && q * d !== a.m ? q - 1n : q;
}
/** 最も近い整数 */
export const nearest = (a: Big): bigint =>
  a.e >= 0 ? a.m * p10(a.e) : -a.e > len(a.m) + 1 ? 0n : divR(a.m, p10(-a.e));

/* ---------- 固定小数点（10^W 倍した整数）の級数 ---------- */
/** a を 10^W 倍した整数 */
function fix(a: Big, W: number): bigint {
  const k = a.e + W;
  return k >= 0 ? a.m * p10(k) : -k > len(a.m) + 1 ? 0n : divR(a.m, p10(-k));
}
const cache = new Map<string, bigint>();
const memo = (k: string, W: number, f: (W: number) => bigint): bigint => {
  const id = `${k}${W}`;
  let v = cache.get(id);
  if (v === undefined) {
    v = f(W + 6) / 1000000n;
    cache.set(id, v);
  }
  return v;
};
/** Σ (±1)^k / ((2k + 1) n^(2k + 1))。arctan(1/n)（alt）か artanh(1/n) */
function inv(n: bigint, W: number, alt: boolean): bigint {
  let t = p10(W) / n,
    s = t;
  const n2 = n * n;
  for (let k = 1n; t; k++) {
    t /= n2;
    const q = t / (2n * k + 1n);
    s += alt && k % 2n ? -q : q;
  }
  return s;
}
/** Machin の公式 */
const piF = (W: number): bigint => memo('pi', W, (w) => 4n * (4n * inv(5n, w, true) - inv(239n, w, true)));
const ln10F = (W: number): bigint =>
  memo('ln', W, (w) => 2n * (23n * inv(31n, w, false) + 17n * inv(49n, w, false) + 10n * inv(161n, w, false)));
export const pi = (P: number): Big => round(big(piF(P + 3), -P - 3), P);

/** e^a。a の絶対値は 10^10 未満 */
export function exp(a: Big, P: number): Big {
  if (isZero(a)) return ONE;
  const W = P + 12 + Math.max(0, lead(a) + 1),
    L = ln10F(W),
    x = fix(a, W),
    k = divR(x, L),
    one = p10(W),
    H = 8n;
  let r = (x - k * L) >> H,
    s = one,
    t = one;
  for (let i = 1n; t; i++) {
    t = (t * r) / one / i;
    s += t;
  }
  for (r = H; r > 0n; r--) s = (s * s) / one;
  return round(big(s, Number(k) - W), P);
}
/** e^a − 1。0 に近い a でも桁を失わない */
export function expm1(a: Big, P: number): Big {
  if (isZero(a)) return ZERO;
  return sub(exp(a, P + Math.max(0, -lead(a)) + 3), ONE, P);
}
/** 自然対数。a は正 */
export function ln(a: Big, P: number): Big {
  const d = sub(a, ONE, P);
  if (isZero(d)) return ZERO;
  /* 1 に近い a では答えが小さいので、その分だけ桁を足す */
  const W = P + 14 + Math.max(0, -lead(d)),
    k = lead(a) + (a.m.toString()[0] > '3' ? 1 : 0),
    one = p10(W),
    H = 6;
  let u = fix(big(a.m, a.e - k), W);
  for (let i = 0; i < H; i++) u = isqrt(u * one);
  const y = ((u - one) * one) / (u + one),
    y2 = (y * y) / one;
  let t = y,
    s = y;
  for (let i = 3n; t; i += 2n) {
    t = (t * y2) / one;
    s += t / i;
  }
  return round(big((s << BigInt(H + 1)) + BigInt(k) * ln10F(W), -W), P);
}
/** [sin a, cos a]。a はラジアン */
export function sincos(a: Big, P: number): [Big, Big] {
  if (isZero(a)) return [ZERO, ONE];
  const W = P + 12 + Math.abs(lead(a)),
    one = p10(W),
    half = piF(W) / 2n,
    x = fix(a, W),
    q = divR(x, half),
    r = x - q * half,
    r2 = (r * r) / one;
  let s = r,
    c = one,
    t = r;
  for (let i = 2n; t; i += 2n) {
    t = -(t * r2) / one / (i * (i + 1n));
    s += t;
  }
  t = one;
  for (let i = 1n; t; i += 2n) {
    t = -(t * r2) / one / (i * (i + 1n));
    c += t;
  }
  const n = Number(((q % 4n) + 4n) % 4n),
    [y, z] = [
      [s, c],
      [c, -s],
      [-s, -c],
      [-c, s],
    ][n];
  return [round(big(y, -W), P), round(big(z, -W), P)];
}
/** 逆正接 [rad] */
export function atan(a: Big, P: number): Big {
  if (isZero(a)) return ZERO;
  if (a.m < 0n) return neg(atan(neg(a), P));
  if (cmp(a, ONE) > 0) {
    const Q = P + 5;
    return sub(div(pi(Q), big(2n), Q), atan(div(ONE, a, Q), Q), P);
  }
  const W = P + 14 + Math.max(0, -lead(a)),
    one = p10(W),
    H = 5;
  let x = fix(a, W);
  for (let i = 0; i < H; i++) x = (x * one) / (one + isqrt(one * one + x * x));
  const x2 = (x * x) / one;
  let t = x,
    s = x;
  for (let i = 3n; t; i += 2n) {
    t = -(t * x2) / one;
    s += t / i;
  }
  return round(big(s << BigInt(H), -W), P);
}
