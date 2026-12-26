/* 偏光: 明るい所で重ねた 2 枚の円い偏光板。右の 1 枚が回り、直角になると重なりが真っ黒になる。線は透過軸の向き */
import { P, r1, TAU } from '../draw';

export const loop = 10;
/** 板の半径と、2 枚の中心 */
const R = 20,
  XA = 47,
  XB = 73,
  CY = 24;
/** 透過軸の向き a の平行な線 */
function lines(x: number, a: number): string {
  let d = '';
  for (let k = -16; k <= 16; k += 4) {
    const h = Math.sqrt(R * R - k * k) - 1.2,
      c = Math.cos(a),
      s = Math.sin(a);
    d += `M${r1(x - c * h - s * k)} ${r1(CY + s * h - c * k)}L${r1(x + c * h - s * k)} ${r1(CY - s * h - c * k)}`;
  }
  return P('t', d, ' stroke="#4a535c" opacity=".55"');
}
export function art(t: number): string {
  const a = (Math.PI / 2) * (0.5 - 0.5 * Math.cos((t / loop) * TAU + 1.9)),
    dark = 1 - Math.cos(a) ** 2,
    h = Math.sqrt(R * R - 13 * 13),
    lens = `M60 ${r1(CY - h)}A${R} ${R} 0 0 1 60 ${r1(CY + h)}A${R} ${R} 0 0 1 60 ${r1(CY - h)}Z`,
    disc = (x: number, c: string): string =>
      `<circle cx="${x}" cy="${CY}" r="${R}" class="${c}" style="fill:#aeb6bb"/>`;
  return (
    disc(XA, 'c t') +
    disc(XB, 'c t') +
    lines(XA, 0) +
    lines(XB, a) +
    `<path d="${lens}" style="fill:#0c0f13;stroke:none" opacity="${r1((0.3 + 0.7 * dark) * 100) / 100}"/>` +
    `<circle cx="${XA}" cy="${CY}" r="${R}" class="c"/><circle cx="${XB}" cy="${CY}" r="${R}" class="kr"/>` +
    `<circle class="ka" cx="${r1(XB + R * Math.cos(a))}" cy="${r1(CY - R * Math.sin(a))}" r="2.8"/>`
  );
}
