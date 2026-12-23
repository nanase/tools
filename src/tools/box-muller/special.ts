/** 不完全ガンマ関数と不完全ベータ関数。級数と連分数で求める */

const TINY = 1e-300,
  EPS = 1e-13;
/** Lanczos の近似の係数（g = 5、6 項） */
const LANCZOS = [
  76.18009172947146, -86.50532032941678, 24.01409824083091, -1.231739572450155, 0.001208650973866179,
  -0.000005395239384953,
];
/** ガンマ関数の自然対数（x > 0） */
export function logGamma(x: number): number {
  const t = x + 5.5,
    s = LANCZOS.reduce((sum, c, j) => sum + c / (x + 1 + j), 1.000000000190015);
  return (x + 0.5) * Math.log(t) - t + Math.log((2.5066282746310007 * s) / x);
}

/** 正則化した下側の不完全ガンマ関数 P(a, x) */
export function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  const k = Math.exp(-x + a * Math.log(x) - logGamma(a));
  if (x < a + 1) {
    let term = 1 / a,
      sum = term;
    for (let n = 1; n < 300 && term > sum * EPS; n++) {
      term *= x / (a + n);
      sum += term;
    }
    return sum * k;
  }
  let b = x + 1 - a,
    c = 1 / TINY,
    d = 1 / b,
    h = d;
  for (let i = 1; i < 300; i++) {
    const an = -i * (i - a);
    b += 2;
    d = 1 / (an * d + b || TINY);
    c = b + an / c || TINY;
    h *= d * c;
    if (Math.abs(d * c - 1) < EPS) break;
  }
  return 1 - k * h;
}

/** 不完全ベータ関数の連分数 */
function betaFraction(a: number, b: number, x: number): number {
  let c = 1,
    d = 1 / (1 - ((a + b) * x) / (a + 1) || TINY),
    h = d;
  const next = (e: number): number => {
    d = 1 / (1 + e * d || TINY);
    c = 1 + e / c || TINY;
    h *= d * c;
    return d * c;
  };
  for (let m = 1; m < 400; m++) {
    next((m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)));
    if (Math.abs(next((-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1))) - 1) < EPS) break;
  }
  return h;
}
/** 正則化した不完全ベータ関数 I_x(a, b)。1 − x を別に受け取り、x が 1 に近いときの桁落ちを避ける */
export function betaI(a: number, b: number, x: number, rest = 1 - x): number {
  if (x <= 0) return 0;
  if (rest <= 0) return 1;
  const k = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(rest));
  return x < (a + 1) / (a + b + 2) ? (k * betaFraction(a, b, x)) / a : 1 - (k * betaFraction(b, a, rest)) / b;
}
