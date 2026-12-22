import { mod, P, r1, TAU } from '../draw';

export const loop = 6;

const CX = 60,
  CY = 24,
  RS = 12.4,
  RM = 13.1;
/** コロナの筋 [角度 °, 先までの距離, 太さ °]。太陽活動の弱い時期の形で、赤道の側（左右）へ長く伸び、極では短い */
const RAY: [number, number, number][] = [
  [-3, 53, 10],
  [31, 33, 9],
  [-33, 30, 9],
  [90, 20.5, 12],
  [-88, 20.5, 12],
  [150, 31, 9],
  [-148, 34, 9],
  [179, 52, 10],
];
/** 光の強さが同じ所を結んだ輪郭。k が小さいほど内側 */
const halo = (k: number): string => {
  let d = '';
  for (let i = 0; i < 120; i++) {
    const a = i * 3;
    let e = 0;
    for (const [c, l, w] of RAY) {
      const x = Math.abs(mod(a - c + 180, 360) - 180);
      e = Math.max(e, (l - 15) * Math.exp(-x / w));
    }
    const r = 14.6 + 1.6 * k + e * k,
      b = (a / 360) * TAU;
    d += `${i ? 'L' : 'M'}${r1(CX + r * Math.cos(b))} ${r1(CY + r * Math.sin(b))}`;
  }
  return `${d}Z`;
};
const CORONA =
  P('fa', halo(1), ' opacity=".28"') + P('fa', halo(0.6), ' opacity=".35"') + P('fa', halo(0.25), ' opacity=".6"');

/** 月の中心と太陽の中心の差（正が右）。皆既の前後はゆっくり、部分食は速く進める */
const gap = (u: number): number => {
  if (u < 2) return -0.9 - 29 * (u / 2) ** 2;
  if (u < 2.4) return 99;
  if (u < 4.4) return 0.9 + 29 * (1 - (u - 2.4) / 2) ** 2;
  return 0.9 - (1.8 * (u - 4.4)) / 1.6;
};

/* 皆既日食: 月は空を右から左へ進む。皆既の間は月の縁の外にコロナだけが見え、始まりと終わりに
   縁の 1 か所から光がこぼれる */
export function art(t: number): string {
  const d = gap(mod(t, loop)),
    q = Math.abs(d),
    mx = CX + d * 0.9,
    my = CY - d * 0.44,
    co = Math.max(0, Math.min(1, 1 - (q - 1.2) / 2.4)),
    dia = Math.max(0, Math.min(1, (q - 0.55) / 0.35)) * Math.max(0, Math.min(1, 1 - (q - 1.2) / 2.6));
  let s = co > 0 ? `<g opacity="${r1(co)}">${CORONA}</g>` : '';
  s += `<circle class="fa" cx="${CX}" cy="${CY}" r="${RS}"/>`;
  if (q < 26)
    s += `<circle class="hd" cx="${r1(mx)}" cy="${r1(my)}" r="${RM}"/><circle class="c" cx="${r1(mx)}" cy="${r1(my)}" r="${RM}" opacity="${r1(Math.min(1, (26 - q) / 6))}"/>`;
  if (dia > 0) {
    const g = d < 0 ? 1 : -1,
      x = CX + g * 12.2 * 0.9,
      y = CY - g * 12.2 * 0.44,
      L = 10 * dia,
      w = 2 * dia;
    let f = '';
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8 - 0.45,
        b = a + TAU / 16,
        r = i % 2 ? L * 0.62 : L;
      f += `${i ? 'L' : 'M'}${r1(x + r * Math.cos(a))} ${r1(y + r * Math.sin(a))}L${r1(x + w * 1.5 * Math.cos(b))} ${r1(y + w * 1.5 * Math.sin(b))}`;
    }
    s += `${P('ka', `${f}Z`)}<circle class="hd" cx="${r1(x)}" cy="${r1(y)}" r="${r1(1.7 * dia)}"/>`;
  }
  return s;
}
