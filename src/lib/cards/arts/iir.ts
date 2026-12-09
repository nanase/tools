import { P, r1, TAU } from '../draw';

export const loop = TAU / 1.5;

/* IIR フィルタ: 通過域の端が規格の中で動く */
export function art(t: number): string {
  return (
    P('c d', 'M4 16H58V44M66 4V34H116') +
    `<g${t ? ` transform="translate(${r1(3 * Math.sin(t * 1.5))} 0)"` : ''}>` +
    P(
      'a',
      'M4 11C9 11 11 14 16 14S24 10 30 10S38 14 44 14S52 10 56 11C59 12 60 26 64 44C66 38 68 35 72 35S78 40 80 44C82 39 85 35 92 35S104 37 116 38',
    ) +
    '</g>'
  );
}
