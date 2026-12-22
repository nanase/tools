import { gbDot, P, pl, r1, TAU } from '../draw';

export const loop = 4;

/* ラプラス変換: 伝達関数 |H(s)| の曲面（高さは対数）。手前の切り口が虚軸の上で、青い断面が周波数特性になる。
   奥の 2 つの × が極で、虚軸に近づくほど断面の山が高く細くなる */
const WM = 2.3,
  /* 山の近くだけ細かく取る */
  HALF = [0, 0.35, 0.6, 0.78, 0.9, 1, 1.1, 1.22, 1.4, 1.65, 1.95, WM],
  WS = [
    ...HALF.slice(1)
      .map((w) => -w)
      .reverse(),
    ...HALF,
  ],
  S1 = -1.6;
/** σ・ω での高さ */
const hgt = (s: number, w: number, a: number): number => {
  const d = Math.hypot(s - a, w - 1) * Math.hypot(s - a, w + 1),
    db = 20 * Math.log10((a * a + 1) / Math.max(d, 1e-6));
  return 1.02 * (Math.max(-16, Math.min(15, db)) + 16);
};
const px = (s: number, w: number): number => 67.5 + w * 21 + s * 9,
  py = (s: number, h: number): number => 44 + s * 13 - h;
const FINE = Array.from({ length: 47 }, (_, i) => -WM + i / 10);
export function art(t: number): string {
  const a = -0.36 + 0.18 * Math.cos((TAU * t) / loop),
    /* 極の上を必ず通る切り口 */
    list = [S1, 0.4 * S1 + 0.6 * a, a, a / 2];
  const row = (s: number, ws: number[]): string => pl(ws.map((w) => [px(s, w), py(s, hgt(s, w, a))]));
  /* 切り口の下は、曲面の左右の縁をたどって手前の切り口の端までつなぐ */
  const all = [...list, 0],
    edge = (q: number, w: number): [number, number][] =>
      all.filter((v) => v > q).map((v) => [px(v, w), py(v, hgt(v, w, a))]);
  const L0 = `${r1(px(0, -WM))} 44`,
    R0 = `${r1(px(0, WM))} 44`,
    join = (p: [number, number][]): string => pl(p).replace('M', 'L');
  let s = '';
  for (const q of list) {
    const d = row(q, WS),
      body = `${d}${join(edge(q, WM))}L${R0}L${L0}${join(edge(q, -WM).reverse())}Z`;
    s += P('hd', body) + P('fc', body, ' style="opacity:.16"') + P('c', d, q === a ? '' : ' opacity=".55"');
    if (q === a)
      for (const w of [-1, 1]) {
        const x = px(a, w),
          y = Math.max(5.5, py(a, hgt(a, w, a)));
        s += gbDot('hd', x, y, 3.6);
        s += P('a', `M${r1(x - 2.4)} ${r1(y - 2.4)}l4.8 4.8m0 -4.8l-4.8 4.8`);
      }
  }
  /* 左の側面と、曲面の左右の縁 */
  const left = pl([[px(S1, -WM), py(S1, hgt(S1, -WM, a))], ...edge(S1, -WM)]),
    right = pl([[px(S1, WM), py(S1, hgt(S1, WM, a))], ...edge(S1, WM)]),
    wall = `${left}L${L0}L${r1(px(S1, -WM))} ${r1(py(S1, 0))}Z`;
  s += P('hd', wall) + P('fc', wall, ' style="opacity:.35"') + P('c', left + right, ' opacity=".55"');
  const f = row(0, FINE),
    foot = `L${R0}L${L0}Z`;
  return s + P('hd', f + foot) + P('fb', f + foot, ' opacity=".3"') + P('b', f) + P('c', `M${L0}L${R0}`);
}
