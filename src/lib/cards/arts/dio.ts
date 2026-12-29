/** ダイオード: 左から来た交流の波が図記号を通り、上の山だけが右へ出る */
import { fx, gbDot, mod, P, r1, TAU } from '../draw';

export const loop = 2.4;
const LEN = 21;
export function art(t: number): string {
  const u = mod(t / loop, 1),
    y = (x: number): number => Math.sin(TAU * ((x - 44) / LEN - u + 0.25)),
    on = Math.max(0, y(43)),
    /* 出力は入力と同じ時刻に変わる */
    top = (x: number): number => 24 - 17 * Math.max(0, y(x - 34));
  return (
    P('c t', 'M3 24H46M74 24H117') +
    P(
      'b',
      fx((x) => 24 - 17 * y(x), 3, 43, 40),
    ) +
    P('fa', `${fx(top, 77, 117, 60)}V24H77Z`, ' opacity=".3"') +
    P('a', fx(top, 77, 117, 60)) +
    P('c', 'M44 24H50M70 24H76') +
    P('hd', 'M50 13V35L69 24Z') +
    `<g opacity="${r1(0.2 + 0.8 * on)}">${P('fa', 'M50 13V35L69 24Z')}</g>` +
    P('c', 'M50 13V35L69 24Z') +
    P('c w', 'M70 12V36') +
    gbDot('hd', 43, 24 - 17 * y(43), 3.6) +
    gbDot('fb', 43, 24 - 17 * y(43), 2.6) +
    gbDot('hd', 77, top(77), 3.6) +
    gbDot('fa', 77, top(77), 2.6)
  );
}
