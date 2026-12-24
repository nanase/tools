/** 蛍光灯: 天井に付けた器具。ひもを引くと消え、もう一度引くと両端がだいだい色に光ってから点く */
import { ease, gbDot, mod, P, r1 } from '../draw';

export const loop = 5;
const RAYS = 'M22 37L19 42M50 37L51 43M68 37L69 43M83 37L86 42.500M97 37L102 42',
  BODY = 'M9 3H111V14.500H9Z',
  TUBE = 'M15 20.500H105V30.500H15Z';
/** ひもを引く時刻 [s]。初めで消え、次で点き始める */
const OFF = 1.2,
  ON = 2.2;
const op = (a: number, s: string): string => (a <= 0.02 ? '' : `<g opacity="${Math.min(1, a).toFixed(2)}">${s}</g>`);
/** 両端の電極 */
const ends = (r: number): string => gbDot('ka', 25, 25.5, r) + gbDot('ka', 95, 25.5, r);

/** 管の明るさ。3.3 秒に一瞬光り、3.8 秒から点いたままになる */
function light(u: number): number {
  if (u < OFF) return 1;
  if (u < 1.3) return 1 - (u - OFF) / 0.1;
  if (u >= 3.3 && u < 3.5) return 0.55 * (1 - (u - 3.3) / 0.2);
  return u < 3.8 ? 0 : 0.7 + 0.3 * ease((u - 3.8) / 0.8);
}
export function art(t: number): string {
  const u = mod(t, loop),
    lit = light(u),
    heat = u < ON || u > 4.2 ? 0 : ease((u - ON) / 0.5) * (1 - ease((u - 3.8) / 0.4)),
    pull = Math.max(0, 1 - Math.abs(u - OFF) / 0.22, 1 - Math.abs(u - ON) / 0.22),
    y = 38.5 + 6.5 * ease(pull),
    cord = `M37 14.500V${r1(y - 2)}`;
  return (
    op(lit * 0.13, P('fa', 'M15 30H105L119 48H1Z')) +
    P('c', 'M2 3H118') +
    P('fs', BODY) +
    op(0.3, P('fc', BODY, ' style="opacity:1"')) +
    P('fs', 'M83 14.500H89V19H83Z') +
    P('hd', TUBE) +
    op(0.2 * (1 - lit), P('fc', TUBE)) +
    op(0.75 * lit, P('fa', TUBE)) +
    op(lit, P('pl', 'M19 22.700H101V28.300H19Z', ' style="stroke:none"') + P('a', RAYS)) +
    op(heat * 0.35, ends(7)) +
    op(heat, ends(3)) +
    P('c', TUBE) +
    P('fs', 'M7 14.500H12V34H7ZM108 14.500H113V34H108Z') +
    P('fs', 'M12 20.500H19V30.500H12ZM101 20.500H108V30.500H101Z') +
    P('hl', cord) +
    P('c', cord) +
    gbDot('fs', 37, y, 2.6)
  );
}
