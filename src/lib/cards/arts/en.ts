import { gbDot, mod, P, pl, r1, TAU } from '../draw';

export const loop = 2.4;

/* 内径 50・行程 63.1・連接棒 100 mm を 0.42 倍。右が車体の前、上が吸気、下が排気 */
const CX = 23,
  CY = 24,
  R = 13.2,
  L = 42,
  B = 10.5;
/** 弁の開き（0〜1）。c は開きが最大になる角度 [°] */
const lift = (deg: number, c: number): number => {
  const d = mod(deg - c + 360, 720) - 360;
  return Math.abs(d) < 120 ? Math.cos((d / 120) * (Math.PI / 2)) ** 2 : 0;
};
/** 弁 1 本。s = -1 が上の吸気、1 が下の排気 */
const valve = (s: number, k: number): string => {
  const ux = 0.95,
    uy = 0.31 * s,
    x = 86 - 4 * k * ux,
    y = CY + 5.6 * s - 4 * k * uy;
  return (
    P(
      s < 0 ? 'b' : 'c',
      `M${r1(x + uy * 4)} ${r1(y - ux * 4)}L${r1(x - uy * 4)} ${r1(y + ux * 4)}`,
      ' style="stroke-width:3"',
    ) + P(s < 0 ? 'b' : 'c', `M${r1(x)} ${r1(y)}l${r1(ux * 18)} ${r1(uy * 18)}`)
  );
};
let FIN = '';
for (let i = 0; i < 8; i++) FIN += `M${54 + i * 4} 11V4.5M${54 + i * 4} 37V43.5`;

export function art(t: number): string {
  const deg = mod(t / loop + 412 / 720, 1) * 720,
    a = (deg / 360) * TAU,
    px = CX + R * Math.cos(a),
    py = CY + R * Math.sin(a),
    wx = px + Math.sqrt(L * L - (py - CY) ** 2),
    cr = wx + 5,
    gas = `M${r1(cr)} ${CY - B}H82L88 ${CY - 4}V${CY + 4}L82 ${CY + B}H${r1(cr)}Z`,
    /* 吸気・圧縮は青、燃焼は黄、排気は灰。濃さは圧力の目安 */
    v = (cr - 55) / 27,
    [c, op] = deg < 355 ? ['fb', deg < 180 ? 0.3 : 0.3 + 0.45 * v] : deg < 500 ? ['fa', 0.35 + 0.6 * v] : ['fc', 0.35],
    /* つり合いおもり: ピンの反対側の扇形 */
    wt = [[px, py]] as [number, number][];
  for (let i = 0; i <= 10; i++) {
    const b = a + Math.PI - 1.15 + (2.3 * i) / 10;
    wt.push([CX + 15.5 * Math.cos(b), CY + 15.5 * Math.sin(b)]);
  }
  let s =
    P('c t', FIN) +
    P(c, gas, ` style="opacity:${r1(op)}"`) +
    P('c', `M52 ${CY - B - 1}H82L85 13V4M91 4V14L97 16M52 ${CY + B + 1}H82L85 35V44M91 44V34L97 32`) +
    P('c', `M52 ${CY - B - 1}H40Q36 5 23 5A19 19 0 0 0 23 43Q36 43 40 ${CY + B + 1}H52`) +
    P('c', 'M97 8H109Q115 8 115 14V34Q115 40 109 40H97Z') +
    valve(-1, lift(deg, 105)) +
    valve(1, lift(deg, 615)) +
    P('fc', `${pl(wt)}Z`) +
    P('hd', `M${r1(wx - 7)} ${CY - B}H${r1(cr)}V${CY + B}H${r1(wx - 7)}Z`) +
    P(
      'c',
      `M${r1(wx - 7)} ${CY - B + 0.6}H${r1(cr)}V${CY + B - 0.6}H${r1(wx - 7)}ZM${r1(cr - 2.5)} ${CY - B + 1}V${CY + B - 1}`,
    ) +
    P('a', `M${r1(px)} ${r1(py)}L${r1(wx)} ${CY}`, ' style="stroke-width:4"') +
    gbDot('fs', px, py, 2.8) +
    gbDot('fs', wx, CY, 1.8) +
    gbDot('fs', CX, CY, 2.6);
  /* カム: クランクの半分の速さで回る */
  const b = a / 2;
  s +=
    P(
      'fc',
      `M${r1(107.5 + 3.6 * Math.sin(b))} ${r1(CY - 3.6 * Math.cos(b))}A3.6 3.6 0 1 0 ${r1(107.5 - 3.6 * Math.sin(b))} ${r1(CY + 3.6 * Math.cos(b))}L${r1(107.5 + 6.6 * Math.cos(b))} ${r1(CY + 6.6 * Math.sin(b))}Z`,
      ' style="opacity:1"',
    ) + gbDot('hd', 107.5, CY, 1.4);
  if (deg > 345 && deg < 425)
    s += P('ka', `M84 ${CY - 6}l1.5 4.2l4.2 1.8l-4.2 1.8l-1.5 4.2l-1.5 -4.2l-4.2 -1.8l4.2 -1.8Z`);
  return s;
}
