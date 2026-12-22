import { P, pl, r1, TAU } from '../draw';

export const loop = 4;

/* シェーディング: 左から、つやのない石こうのような面（Lambert）、広いつや（Phong）、鋭い芯と長いすそのつや（GGX）。
   明るさは段に分けて塗る。陰は面の向きと光の角度、つやは光と目の真ん中の向きから決める */
const R = 18.2,
  CY = 24;
type V = [number, number, number];
/** 向き d から角度 th（ラジアン）以内の面を、球の正面図の多角形にする。裏へ回った所は縁に沿わせる */
function cap(cx: number, d: V, th: number): string {
  const [x, y, z] = d,
    h = Math.hypot(x, y) || 1,
    e: V = [-y / h, x / h, 0],
    u: V = [(-x * z) / h, (-y * z) / h, h],
    c = Math.cos(th),
    s = Math.sin(th),
    a: [number, number][] = [];
  for (let i = 0; i < 24; i++) {
    const p = (i / 24) * TAU,
      q = [0, 1, 2].map((k) => c * d[k] + s * (Math.cos(p) * e[k] + Math.sin(p) * u[k])),
      m = q[2] < 0 ? 1 / Math.hypot(q[0], q[1]) : 1;
    a.push([cx + R * q[0] * m, CY + R * q[1] * m]);
  }
  return `${pl(a)}Z`;
}
const COL = ['w2', 'fa', 'fb'],
  CX = [22.4, 60, 97.6];

export function art(t: number): string {
  const a = -2.3 + 0.9 * Math.sin((TAU * t) / loop),
    e = 0.95,
    l: V = [Math.sin(e) * Math.cos(a), Math.sin(e) * Math.sin(a), Math.cos(e)],
    /* 目は正面なので、光と目の真ん中の向きは傾きが半分 */
    h: V = [Math.sin(e / 2) * Math.cos(a), Math.sin(e / 2) * Math.sin(a), Math.cos(e / 2)];
  let s = '';
  CX.forEach((cx, i) => {
    /* 球を暗く塗ってから、光に近い面ほど球の色を濃く重ねる */
    const ball = `<circle class="hd" cx="${cx}" cy="${CY}" r="${R}"/><circle class="${COL[i]}" cx="${cx}" cy="${CY}" r="${R}"/>`,
      /* [光からの角度, 塗りの濃さ]。段の境は明るさの 0・0.45・0.8 */
      lit: [number, number][] = [
        [1.57, 0.4],
        [1.1, 0.5],
        [0.64, 0.9],
      ];
    s += `${ball}<circle class="pd" cx="${cx}" cy="${CY}" r="${R}" fill-opacity=".72"/>`;
    for (const [th, o] of lit) s += P(COL[i], cap(cx, l, th), ` fill-opacity="${o}"`);
    if (i === 1) s += P('pl', cap(cx, h, 0.42), ' fill-opacity=".45"') + P('pl', cap(cx, h, 0.27));
    if (i === 2)
      s +=
        P('pl', cap(cx, h, 0.5), ' fill-opacity=".25"') +
        P('pl', cap(cx, h, 0.3), ' fill-opacity=".4"') +
        P('pl', cap(cx, h, 0.15));
    s += `<circle class="c t" cx="${cx}" cy="${CY}" r="${R}"/>`;
  });
  return s.replace(/-0 /g, '0 ').replace(/\d+\.\d{3,}/g, (v) => `${r1(+v)}`);
}
