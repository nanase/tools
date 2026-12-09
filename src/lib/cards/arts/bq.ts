import { powerDb } from '@lib/num/db';
import { fx, P, TAU } from '../draw';

export const loop = TAU / 1.3;

/* 双2次フィルタ: 遮断周波数が動く */
export function art(t: number): string {
  const lp = (r: number, Q: number): number => -powerDb((1 - r * r) ** 2 + (r / Q) ** 2);
  const c = 10 ** (0.35 * Math.sin(t * 1.3)),
    F = (x: number): number => 10 ** (((x - 4) / 112) * 3 - 1.4) / c;
  return (
    P('c d', 'M4 24H116') +
    P(
      'a',
      fx((x) => Math.min(44, 12 - 0.55 * lp(F(x), 1.5)), 4, 116, 56),
    ) +
    P(
      'b',
      fx((x) => Math.min(44, 30 - 0.42 * lp(F(x) * 1.6, 0.5)), 4, 116, 56),
    )
  );
}
