import { fx, mod, P, r1 } from '../draw';

export const loop = 3;

/* 畳み込み: 反転したカーネルが矩形の入力の上を滑り、重なりの面積（塗り）が上の出力の曲線を描いていく */
export function art(t: number): string {
  const c = 24 + mod(28 + (76 * t) / 3, 76),
    tau = 8,
    a = 30,
    b = 60,
    /* y(c) = ∫ rect(x)·e^(−(c − x)/τ)/τ dx */
    y = (u: number) => (u <= a ? 0 : Math.exp(-(u - Math.min(u, b)) / tau) - Math.exp(-(u - a) / tau)),
    h = (x: number) => (x > c + 1e-6 ? 44 : 44 - 14 * Math.exp(-Math.max(0, c - x) / tau)),
    lo = a,
    hi = Math.min(b, c);
  let fill = '';
  if (hi > lo) fill = P('fa g', `${fx(h, lo, hi, 24)}L${r1(hi)} 44L${r1(lo)} 44Z`);
  return (
    P('c t', 'M4 22H116M4 44H116') +
    P(
      'a g',
      fx((u) => 22 - 15 * y(u), 4, 116, 112),
    ) +
    P(
      'a',
      fx((u) => 22 - 15 * y(u), 4, c, Math.max(2, Math.round(c - 4))),
    ) +
    fill +
    P('b', `M4 44H${a}V30H${b}V44H116`) +
    P('c', `${fx(h, 4, c, 60)}L${r1(c)} 44`) +
    P('c d t', `M${r1(c)} 4V46`)
  );
}
