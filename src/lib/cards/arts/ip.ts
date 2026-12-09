import { fx, P, r1, TAU } from '../draw';

export const loop = TAU / 2.4;

/* 倒立振子: 振子が揺れ、台車が支える。右は角度の履歴 */
export function art(t: number): string {
  const th = (s: number): number => 0.3 * Math.sin((t - s) * 2.4),
    a = th(0) + 0.43,
    px = 60 + 5 * (Math.sin(t * 2.4 + 0.6) - Math.sin(0.6));
  return (
    P('c', 'M4 42H116') +
    P('c', `M${r1(px - 14)} 30H${r1(px + 14)}V38H${r1(px - 14)}Z`) +
    P('c d', `M${r1(px)} 30V4`) +
    P('a', `M${r1(px)} 30L${r1(px + 26 * Math.sin(a))} ${r1(30 - 26 * Math.cos(a))}`) +
    P(
      'b',
      fx((x) => 18 - 14 * th((116 - x) * 0.04), 84, 116, 32),
    )
  );
}
