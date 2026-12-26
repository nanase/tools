/** 面積の数値積分。区間を半分に分けた結果と比べ、差が小さくなるまで分ける */
const GX = [0.1488743389816312, 0.4333953941292472, 0.6794095682990244, 0.8650633666889845, 0.9739065285171717],
  GW = [0.2955242247147529, 0.2692667193099963, 0.2190863625159821, 0.1494513491505806, 0.0666713443086881];
/** 初めに分ける数、分ける深さと f を計算する回数の上限 */
const PANELS = 8,
  DEEP = 60,
  CALLS = 40000;

/** f の a から b までの面積（a ≦ b）。計算できない値や発散する所を含めば null */
export function integrate(f: (x: number) => number, a: number, b: number): number | null {
  if (a === b) return 0;
  let left = CALLS;
  /** 面積と、|f| の面積 */
  const gauss = (l: number, r: number): [number, number] => {
      const c = (l + r) / 2,
        h = (r - l) / 2;
      let s = 0,
        m = 0;
      for (let i = 0; i < 5; i++) {
        const p = f(c - h * GX[i]),
          q = f(c + h * GX[i]);
        s += GW[i] * (p + q);
        m += GW[i] * (Math.abs(p) + Math.abs(q));
      }
      left -= 10;
      return [s * h, m * h];
    },
    go = (l: number, r: number, [s, m]: [number, number], tol: number, n: number): number => {
      const c = (l + r) / 2,
        p = gauss(l, c),
        q = gauss(c, r),
        sum = p[0] + q[0],
        abs = p[1] + q[1];
      if (!Number.isFinite(abs)) return Number.NaN;
      /* 1/x の 0 のまわりのように、左右の発散が打ち消し合うと sum だけでは気づけないため、|f| の面積も比べる */
      if (Math.abs(sum - s) <= tol && Math.abs(abs - m) <= Math.max(0.05 * abs, tol)) return sum;
      if (n > DEEP || left < 0) return Number.NaN;
      const u = go(l, c, p, tol, n + 1);
      return Number.isNaN(u) ? u : u + go(c, r, q, tol, n + 1);
    },
    edge = (i: number): number => (i === PANELS ? b : a + ((b - a) * i) / PANELS),
    first = Array.from({ length: PANELS }, (_, i) => gauss(edge(i), edge(i + 1))),
    tol = 1e-12 * first.reduce((m, q) => m + q[1], 0);
  if (!Number.isFinite(tol)) return null;
  let s = 0;
  for (const [i, q] of first.entries()) s += go(edge(i), edge(i + 1), q, tol, 0);
  return Number.isFinite(s) ? s : null;
}
