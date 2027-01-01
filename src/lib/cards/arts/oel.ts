/** 有機EL: 重ねた層の中。陰極からの電子（青）と陽極からの正孔（橙の輪）が発光層で出会い、光が下へ抜ける */
import { ease, gbDot, mod, P, r1 } from '../draw';
export const loop = 3.6;
/** 横の位置と、出会う時刻のずれ */
const X = [
  [24, 0],
  [44, 0.42],
  [61, 0.75],
  [79, 0.2],
  [97, 0.58],
];
export function art(t: number): string {
  let s =
    P('fa', 'M8 38H112L118 48H2Z', ' opacity=".28"') +
    `<g opacity=".22">${P('fb', 'M8 9H112V19H8Z')}${P('ka', 'M8 26H112V36H8Z')}</g><g opacity=".34">${P('fa', 'M8 19H112V26H8Z')}</g>` +
    P('fc', 'M8 4H112V9H8Z') +
    P('kr', 'M8 37.500H112') +
    P('c t', 'M8 19H112M8 26H112M8 9V36M112 9V36');
  for (const [x, o] of X) {
    const u = mod(t / loop + o + 0.32, 1),
      k = u / 0.55;
    if (k < 1) {
      const a = Math.min(1, k * 5),
        e = ease(k),
        w = 5 * (1 - e) * Math.sin(k * 11 + x);
      s += `<g opacity="${r1(a)}">${gbDot('fb', x + w, 11 + 11.5 * e, 3)}<circle class="kr" cx="${r1(x - w)}" cy="${r1(34.5 - 12 * e)}" r="2.700" style="fill:var(--screen)"/></g>`;
    } else {
      const v = (u - 0.55) / 0.45,
        y = 22.5 + 27 * v;
      s += `<g opacity="${r1((1 - v) * 5) / 10}">${gbDot('fa', x, 22.5, r1(8 - 3 * v))}</g><g opacity="${r1(Math.min(1, (1 - v) * 3))}">${P('fa', `M${x} ${r1(Math.max(22, y - 11))}L${r1(x + 2.2)} ${r1(y)}H${r1(x - 2.2)}Z`, ' opacity=".6"')}${gbDot('fa', x, y, 2.8)}</g>`;
    }
  }
  return s;
}
