import { fx, P, r1, TAU } from '../draw';

export const loop = TAU / 1.8;

/* FIR フィルタ: 遮断周波数が変わり、係数（窓をかけた sinc）と特性の幅が変わる */
export function art(t: number): string {
  const fc = 0.2 + 0.08 * Math.sin(t * 1.8);
  let d = '';
  for (let k = 0; k < 13; k++) {
    const n = k - 6,
      h = n === 0 ? 2 * fc : Math.sin(TAU * fc * n) / (Math.PI * n),
      w = 0.54 + 0.46 * Math.cos((Math.PI * n) / 6.5);
    d += `M${12 + 8 * k} 34V${r1(34 - (26 * h * w) / 0.4)}`;
  }
  const sg = 4.4 / fc,
    top = 34 - (26 * 2 * fc) / 0.4;
  return (
    P('c d', 'M4 34H116') +
    P(
      'b',
      fx((x) => 34 - (34 - top) * Math.exp(-(((x - 60) / sg) ** 2)), 4, 116, 56),
    ) +
    P('a', d)
  );
}
