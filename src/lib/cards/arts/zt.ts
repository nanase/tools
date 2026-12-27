import { gbDot, mod, P, r1 } from '../draw';

export const loop = 5;

/* z 変換: 数列 aⁿ（a = 0.8）の各項に z⁻ⁿ（単位円の上の z）を掛けた矢印を、順につないだ和。矢印の長さは左のバーの高さと同じで、
   1 本ごとに 50° 回る。|a z⁻¹| < 1 なので、つなぐ先は橙の点 X(z) に収まる */
const N = 10,
  L = 27,
  TH = (50 * Math.PI) / 180,
  OX = 66,
  OY = 42;
const SUM: [number, number][] = [[OX, OY]];
for (let n = 0; n < N; n++) {
  const [x, y] = SUM[n];
  SUM.push([x + L * 0.8 ** n * Math.cos(TH * n), y - L * 0.8 ** n * Math.sin(TH * n)]);
}
const D = 1 - 1.6 * Math.cos(TH) + 0.64,
  EX = OX + (L * (1 - 0.8 * Math.cos(TH))) / D,
  EY = OY - (L * 0.8 * Math.sin(TH)) / D;
export function art(t: number): string {
  const u = mod(t, loop),
    k = u < 0.6 || u > 4.2 ? N : Math.min(N, 1 + Math.floor((u - 0.6) / 0.36));
  let on = '',
    off = '',
    dots = '',
    line = '',
    head = '';
  for (let n = 0; n < N; n++) {
    const x = r1(6 + n * 4.6),
      y = r1(OY - L * 0.8 ** n);
    if (n < k) {
      on += `M${x} ${OY}V${y}`;
      dots += gbDot('fb', x, y, 1.7);
      const [ax, ay] = SUM[n],
        [bx, by] = SUM[n + 1],
        c = Math.cos(TH * n),
        s = -Math.sin(TH * n),
        h = Math.min(5, L * 0.8 ** n * 0.55),
        w = h * 0.48;
      line += `M${r1(ax)} ${r1(ay)}L${r1(bx - c * h * 0.7)} ${r1(by - s * h * 0.7)}`;
      head += `M${r1(bx)} ${r1(by)}L${r1(bx - c * h - s * w)} ${r1(by - s * h + c * w)}L${r1(bx - c * h + s * w)} ${r1(by - s * h - c * w)}Z`;
    } else off += `M${x} ${OY}V${y}`;
  }
  return (
    P('c', `M4 ${OY}H50`) +
    P('c t', `M58 ${OY}H116M${OX} 4V45`) +
    (off ? P('b', off, ' opacity=".25"') : '') +
    P('b', on) +
    dots +
    P('a', line) +
    P('fa', head) +
    gbDot('hd', EX, EY, 3.6) +
    gbDot('ka', EX, EY, 2.6)
  );
}
