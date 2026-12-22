import { gbDot, mod, P, r1, TAU } from '../draw';

export const loop = 6;

const CX = 77,
  CY = 24,
  O = 17;
/** 右半分が照らされた月（光は右から） */
const half = (x: number, y: number, r: number): string =>
  gbDot('hd', x, y, r) + P('fa', `M${r1(x)} ${r1(y - r)}a${r} ${r} 0 0 1 0 ${2 * r}Z`) + gbDot('c', x, y, r);
let RING = '';
for (let i = 0; i < 8; i++) {
  const a = (i * TAU) / 8;
  const x = CX + O * Math.cos(a),
    y = CY - O * Math.sin(a);
  RING +=
    gbDot('hd', x, y, 3.2) +
    P('fc', `M${r1(x)} ${r1(y - 2.4)}a2.4 2.4 0 0 0 0 4.8Z`) +
    P('fa', `M${r1(x)} ${r1(y - 2.4)}a2.4 2.4 0 0 1 0 4.8Z`);
}

/* 月の満ち欠け: 北から見た図で、太陽は右、月は左回り。左の月は北半球で南を向いて見た姿で、満ちるときは右から光る */
export function art(t: number): string {
  const e = mod(0.3125 + t / loop, 1) * TAU,
    mx = CX + O * Math.cos(e),
    my = CY - O * Math.sin(e),
    R = 20,
    X = 25,
    rx = r1(R * Math.abs(Math.cos(e))),
    w = e < Math.PI,
    lit = `M${X} ${CY - R}A${R} ${R} 0 0 ${w ? 1 : 0} ${X} ${CY + R}A${rx} ${R} 0 0 ${Math.cos(e) > 0 === w ? 0 : 1} ${X} ${CY - R}Z`;
  return (
    gbDot('c t', CX, CY, O) +
    RING +
    P('b d', `M${CX} ${CY}L${r1(mx)} ${r1(my)}`) +
    gbDot('fb', CX, CY, 4.6) +
    gbDot('hd', mx, my, 5.2) +
    half(mx, my, 4.2) +
    /* 太陽の光 */
    P('a', 'M116 12H104m4 -3.2l-4 3.2l4 3.2M116 24H104m4 -3.2l-4 3.2l4 3.2M116 36H104m4 -3.2l-4 3.2l4 3.2') +
    gbDot('hd', X, CY, R) +
    P('fa', lit) +
    gbDot('c', X, CY, R)
  );
}
