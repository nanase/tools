/** トランジスタ: 小さな波がベースに入り、同じ形の大きな波が出る */
import { fx, gbDot, mod, P, TAU } from '../draw';

export const loop = 2.4;
export function art(t: number): string {
  const u = mod(t / loop, 1),
    y = (x: number): number => Math.sin(TAU * (x / 21 - u)),
    hi = (x: number): number => 24 - 17 * y(x - 80 + 36),
    lo = (x: number): number => 24 - 3.4 * y(x);
  return (
    P('c t', 'M3 24H34M80 24H117') +
    P('b', fx(lo, 3, 36, 40)) +
    P('a', fx(hi, 80, 117, 70)) +
    P('c', 'M36 24H52M52 19L68 9V3M52 29L68 39V45') +
    P('c w', 'M52 12V36') +
    P('c', 'M58.5 37L66.4 38L63 30.8') +
    gbDot('hd', 36, lo(36), 3.4) +
    gbDot('fb', 36, lo(36), 2.3) +
    gbDot('hd', 80, hi(80), 4) +
    gbDot('fa', 80, hi(80), 3)
  );
}
