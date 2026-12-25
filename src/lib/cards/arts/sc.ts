import { ease, mod, P, r1 } from '../draw';

/* 世界の音階（段の高さが音階ごとに替わる階段を、音符が同じ旋律で上り下りする） */
export const loop = 7.2;
const S = [
    [0, 112, 498, 702, 814, 1200],
    [0, 240, 480, 720, 960, 1200],
    [0, 386, 498, 702, 1088, 1200],
  ],
  TUNE = [2, 3, 4, 3, 1, 0],
  X = 15,
  W = 15;
export function art(t: number): string {
  const q = mod(t, loop) / 2.4,
    k = Math.floor(q),
    u = ease((q - k - 0.86) / 0.14),
    y = (i: number): number => 43 - (S[k][i] + (S[(k + 1) % 3][i] - S[k][i]) * u) * 0.0195;
  let d = `M${X} ${r1(y(0))}`;
  for (let i = 0; i < 6; i++) d += `${i ? `V${r1(y(i))}` : ''}H${X + (i + 1) * W}`;
  const p = mod(t, 2.4) / 0.4,
    n = Math.floor(p),
    v = p - n,
    a = TUNE[n],
    b = TUNE[(n + 1) % 6],
    ya = y(a),
    yb = y(b),
    x = r1(X + W * (a + (b - a) * v + 0.45)),
    z = r1(ya + (yb - ya) * v - 4 * (3 + Math.abs(yb - ya) * 0.2) * v * (1 - v) - 3.4);
  return `${P('hd', `${d}V46H${X}Z`)}${P('fb', `${d}V46H${X}Z`, ' fill-opacity=".25"')}${P('b', d)}<g transform="translate(${x} ${z})"><ellipse class="ka" rx="4" ry="3" transform="rotate(-20)"/>${P('kr', 'M3.4 -1V-14.5C4.6 -11.4 8.8 -11.4 8 -6.8')}</g>`;
}
