import { fx, P, TAU } from '../draw';

export const loop = 48 / 17;

/* オシロスコープ: CH1 はトリガがかかって止まり、CH2 は流れる */
export function art(t: number): string {
  return (
    P('c d', 'M4 24H116') +
    P(
      'a',
      fx((x) => 24 - 12.6 * Math.sin((TAU * (x - 4)) / 36), 4, 112, 54),
    ) +
    P(
      'b',
      fx((x) => 30 - 9.7 * Math.sin((TAU * (x - 4 + t * 17)) / 48), 4, 116, 56),
    )
  );
}
