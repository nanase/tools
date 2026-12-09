import { fx, P, TAU } from '../draw';

export const loop = TAU / 1.5;

/* FM 音源: 変調指数が変わり、波形が変わる */
export function art(t: number): string {
  const I = 2.2 + 1.2 * Math.sin(t * 1.5);
  return (
    P('c d', 'M4 24H116') +
    P(
      'a',
      fx(
        (x) => {
          const p = (TAU * (x - 4)) / 56;
          return 24 - 15 * Math.sin(p + I * Math.sin(p));
        },
        4,
        116,
        112,
      ),
    )
  );
}
