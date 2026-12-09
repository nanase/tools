import { P, r1, TAU } from '../draw';

export const loop = TAU / 1.4;

/* カメラレンズ: ピントの位置が前後し、像面で光線が広がる */
export function art(t: number): string {
  const fp = 100 - 9 * Math.sin(t * 1.4),
    y1 = 13 + (11 * 60) / (fp - 40),
    y2 = 35 - (11 * 60) / (fp - 40),
    yb = 16 + (14 * 60) / (fp - 40);
  return (
    P('c d', 'M4 24H116') +
    P('c', 'M40 5C49 14 49 34 40 43C31 34 31 14 40 5ZM100 6V42') +
    P('a', `M4 13H40L100 ${r1(y1)}M4 35H40L100 ${r1(y2)}`) +
    P('b', `M4 12L40 16L100 ${r1(yb)}M4 26L40 30L100 30`)
  );
}
