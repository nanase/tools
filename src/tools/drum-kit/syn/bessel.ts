/** 円い膜と板の計算に使うベッセル関数 J_m と、その零点 */

/** J_m(x)。Miller の下向きの漸化式で求める */
export function besselJ(m: number, x: number): number {
  if (x === 0) return m === 0 ? 1 : 0;
  const ax = Math.abs(x),
    start = 2 * Math.ceil((Math.max(m, ax) + 12 + Math.sqrt(40 * Math.max(m, ax))) / 2);
  let bjp = 0,
    bj = 1e-30,
    sum = 0,
    ans = 0;
  for (let j = start; j > 0; j--) {
    const bjm = ((2 * j) / ax) * bj - bjp;
    bjp = bj;
    bj = bjm;
    if (Math.abs(bj) > 1e30) {
      bj *= 1e-30;
      bjp *= 1e-30;
      ans *= 1e-30;
      sum *= 1e-30;
    }
    if ((j - 1) % 2 === 0) sum += j === 1 ? bj : 2 * bj;
    if (j - 1 === m) ans = bj;
  }
  const r = ans / sum;
  return x < 0 && m % 2 ? -r : r;
}

/** J_m′(x) */
export const dJ = (m: number, x: number): number =>
  m === 0 ? -besselJ(1, x) : 0.5 * (besselJ(m - 1, x) - besselJ(m + 1, x));

/** f の lo から max までの零点。刻み 0.25 で符号の変化を探し、二分法で詰める */
function zeros(f: (x: number) => number, lo: number, max: number): number[] {
  const out: number[] = [];
  let a = lo,
    fa = f(a);
  while (a < max) {
    const b = a + 0.25,
      fb = f(b);
    if (fa * fb < 0) {
      let p = a,
        q = b,
        fp = fa;
      for (let i = 0; i < 40; i++) {
        const c = (p + q) / 2,
          fc = f(c);
        if (fp * fc <= 0) q = c;
        else {
          p = c;
          fp = fc;
        }
      }
      out.push((p + q) / 2);
    }
    a = b;
    fa = fb;
  }
  return out;
}

/** J_m の零点（max まで） */
export const zerosJ = (m: number, max: number): number[] => zeros((x) => besselJ(m, x), Math.max(0.5, m * 0.98), max);
/** J_m′ の零点（max まで）。m = 0 では 0 も含める */
export const zerosDJ = (m: number, max: number): number[] => [
  ...(m === 0 ? [0] : []),
  ...zeros((x) => dJ(m, x), Math.max(0.5, m * 0.7), max),
];
