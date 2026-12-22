import { P, pl, r1, TAU } from '../draw';

export const loop = 12;

const CX = 60,
  CY = 24,
  A = 30,
  B = 28,
  D = Math.PI / 180;
/** 緯度 [°] の y と、そこの円盤の半分の幅 */
const Y = (la: number): number => CY - B * Math.sin(la * D),
  W = (la: number): number => A * Math.cos(la * D);
/** 緯度 n から s までの縞。縁は自転 ph とともに流れる波（1 周に k 個、高さ h） */
function belt(n: number, s: number, ph: number, k: number, h: number): string {
  const side = (la: number, dir: number, q: number): string => {
    const w = W(la),
      m = h ? 26 : 1,
      p: [number, number][] = [];
    for (let i = 0; i <= m; i++) {
      const lo = (i / m - 0.5) * Math.PI * dir;
      p.push([CX + w * Math.sin(lo), Y(la) + h * Math.cos(lo) * Math.sin(k * (lo - ph) + q)]);
    }
    return pl(p);
  };
  return `${side(n, 1, 0)}A${A} ${B} 0 0 1 ${r1(CX + W(s))} ${r1(Y(s))}${side(s, -1, 2).replace('M', 'L')}A${A} ${B} 0 0 1 ${r1(CX - W(n))} ${r1(Y(n))}Z`;
}
/** 経度 lo・緯度 la の楕円の模様（縁に近いほど細くなる）。裏側では描かない */
const oval = (c: string, lo: number, la: number, rx: number, ry: number): string => {
  const z = Math.cos(lo);
  return z < 0.12
    ? ''
    : `<ellipse class="${c}" cx="${r1(CX + W(la) * Math.sin(lo))}" cy="${r1(Y(la))}" rx="${r1(rx * z)}" ry="${ry}"/>`;
};

/** 衛星: 軌道の半分の幅・大きさ・1 周の間に回る数・t = 0 の角度。内側からイオ・エウロパ・ガニメデ・カリスト。
 *  回る数の比は実際の 9.4 : 4.7 : 2.3 : 1 を丸めた。軌道の大きさは順番だけを合わせて縮め、
 *  木星の自転は縞が見えるように実際より遅くした（実際はイオの 1 周の間に約 4 回） */
const MOONS: [number, number, number, number][] = [
  [36, 2.1, 8, 3.4],
  [42, 1.9, 4, 0.55],
  [47.5, 2.9, 2, 2.75],
  [53, 2.7, 1, 6.05],
];
/** 手前か奥にいる衛星。軌道をわずかに傾けて見る */
const moons = (t: number, front: boolean): string => {
  let s = '';
  for (const [a, r, n, p] of MOONS) {
    const q = p + (TAU * n * t) / loop,
      z = -Math.sin(q);
    if (z > 0 !== front) continue;
    const x = r1(CX + a * Math.cos(q)),
      y = r1(CY + a * 0.09 * z);
    s += `<circle class="hd" cx="${x}" cy="${y}" r="${r + 1}"/><circle class="fc" cx="${x}" cy="${y}" r="${r}" style="opacity:1"/>`;
  }
  return s;
};

/* 木星: 上が北。赤道の両側の濃い縞と、南の縞に食い込む大赤斑。自転で模様は左から右へ動く */
export function art(t: number): string {
  const ph = (TAU * 3 * t) / loop,
    g = ph + 0.32;
  let s =
    moons(t, false) +
    `<ellipse class="hd" cx="${CX}" cy="${CY}" rx="${A}" ry="${B}"/><ellipse class="fa" cx="${CX}" cy="${CY}" rx="${A}" ry="${B}" opacity=".16"/>` +
    P('fc', belt(17, 6, ph, 9, 0.8) + belt(-7, -21, ph, 7, 0.8), ' style="opacity:.3"') +
    P('fa', belt(17, 6, ph, 9, 0.8) + belt(-7, -21, ph, 7, 0.8), ' opacity=".42"') +
    P('fa', belt(28, 24, ph, 0, 0) + belt(-32, -36, ph, 0, 0), ' opacity=".3"') +
    P('fc', belt(-44, -64, ph, 0, 0), ' style="opacity:.25"');
  for (let i = 0; i < 6; i++) s += oval('hd', ph + (i * TAU) / 6 + 0.9, -40, 1.8, 1);
  s += oval('hd', g, -22, 8.6, 4.9) + oval('ka', g, -22, 6.8, 3.6).replace('/>', ' opacity=".6"/>');
  s += `<ellipse class="c" cx="${CX}" cy="${CY}" rx="${A}" ry="${B}"/>`;
  return s + moons(t, true);
}
