import { mod, P, r1 } from '../draw';

export const loop = 4;

/* PNG: 上の 2 段が画像の前の行と今の行。左・上・左上の 3 画素から Paeth の式で今の画素を予測する。
   下のバーは今の行の値で、済んだ列は元の値（灰色の長いバー）から予測との差（黄の短いバー）に変わる */
const UP = [2, 3, 5, 9, 9, 8, 3, 2],
  NOW = [2, 4, 6, 9, 9, 7, 3, 1],
  CW = 14,
  CH = 10,
  Y1 = 3,
  Y2 = 13,
  BASE = 43.5;
const DIF = NOW.map((x, i) => {
  const a = i ? NOW[i - 1] : 0,
    b = UP[i],
    c = i ? UP[i - 1] : 0,
    p = a + b - c,
    pa = Math.abs(p - a),
    pb = Math.abs(p - b),
    pc = Math.abs(p - c);
  return x - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
});
const X = (i: number): number => 4 + i * CW;
const cell = (i: number, y: number, v: number): string =>
  P('fb', `M${r1(X(i) + 0.4)} ${y}h${CW - 0.8}v${CH}h-${CW - 0.8}Z`, ` fill-opacity="${r1(v / 9)}"`);
const ROWS =
  UP.map((v, i) => cell(i, Y1, v)).join('') +
  NOW.map((v, i) => cell(i, Y2, v)).join('') +
  P('c t', `M4 ${Y1}H116V${Y2 + CH}H4ZM4 ${Y2}H116`);

export function art(t: number): string {
  const k = Math.min(7, 1 + mod(Math.floor((t * 9) / loop + 1e-9) + 1, 9)),
    m = (i: number, y: number): [number, number] => [X(i) + CW / 2, y + CH / 2],
    [x, y] = m(k, Y2),
    dots = [m(k - 1, Y2), m(k, Y1), m(k - 1, Y1)];
  let raw = '',
    dif = '';
  NOW.forEach((v, i) => {
    const h = i <= k ? DIF[i] * 2 : v * 2,
      d = `M${r1(X(i) + 2.5)} ${BASE}v${r1(-h || -0.7)}h${CW - 5}V${BASE}Z`;
    if (i <= k) dif += d;
    else raw += d;
  });
  const lines = dots.map(([a, b]) => `M${r1(a)} ${r1(b)}L${r1(x)} ${r1(y)}`).join('');
  let s = `${ROWS}<rect class="hl" x="${r1(X(k))}" y="${Y2}" width="${CW}" height="${CH}"/>`;
  s += `<rect class="kr" x="${r1(X(k))}" y="${Y2}" width="${CW}" height="${CH}"/>${P('hl', lines)}${P('a', lines)}`;
  for (const [a, b] of dots) s += `<circle class="fa" cx="${r1(a)}" cy="${r1(b)}" r="2.2"/>`;
  s += `<circle class="ka" cx="${r1(x)}" cy="${r1(y)}" r="2.6"/>`;
  return s + P('fc', raw) + P('fa', dif) + P('c t', `M4 ${BASE}H116`);
}
