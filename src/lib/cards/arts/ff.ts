import { fx, mod, P, r1, TAU } from '../draw';

export const loop = 4;

/* FFT: 8 点のサンプルを偶数番（青）と奇数番（灰）に分け、それぞれの 4 点の DFT から最後の段のバタフライで X を作る。
   円の矢印は E[k] と W^k O[k]。和が上の段の X[k]、差が下の段の X[k + 4] で、バーの長さは大きさ |X| */
const f = (i: number): number =>
    0.12 +
    0.5 * Math.sin((TAU * i) / 8 + 0.4) +
    0.36 * Math.cos((TAU * 2 * i) / 8 + 0.9) +
    0.22 * Math.cos((TAU * 3 * i) / 8),
  S = Array.from({ length: 8 }, (_, i) => f(i)),
  sx = (i: number): number => 5.5 + i * 4;
/** 番号 i0 から 2 つおきのサンプルの分だけ足した、X[k] の中身（奇数番には回転因子が掛かった形になる） */
const part = (k: number, i0: number): [number, number] => {
  let re = 0,
    im = 0;
  for (let i = i0; i < 8; i += 2) {
    re += S[i] * Math.cos((TAU * k * i) / 8);
    im -= S[i] * Math.sin((TAU * k * i) / 8);
  }
  return [re, im];
};
const E = [0, 1, 2, 3].map((k) => part(k, 0)),
  O = [0, 1, 2, 3].map((k) => part(k, 1)),
  X = [1, -1].map((g) => E.map(([a, b], k) => Math.hypot(a + g * O[k][0], b + g * O[k][1]))),
  VM = 7.4 / Math.max(...[...E, ...O].map(([a, b]) => Math.hypot(a, b))),
  XM = 16 / Math.max(...X.flat()),
  YT = 12.5,
  YB = 35.5,
  DX = 49,
  R = 8.6;
const arrow = (y: number, [re, im]: [number, number], c: string, fl: string): string => {
  const dx = re * VM,
    dy = -im * VM,
    L = Math.max(0.1, Math.hypot(dx, dy)),
    ux = dx / L,
    uy = dy / L,
    h = Math.min(4.4, L),
    bx = DX + dx - ux * h,
    by = y + dy - uy * h,
    w = h * 0.6;
  return (
    P(c, `M${DX} ${y}L${r1(bx)} ${r1(by)}`) +
    P(fl, `M${r1(DX + dx)} ${r1(y + dy)}L${r1(bx - uy * w)} ${r1(by + ux * w)}L${r1(bx + uy * w)} ${r1(by - ux * w)}Z`)
  );
};
const stems = (i0: number, c: string, fl: string): string => {
  let d = '',
    o = '';
  for (let i = i0; i < 8; i += 2) {
    const y = r1(24 - 14 * S[i]);
    d += `M${sx(i)} 24V${y}`;
    o += `M${sx(i) - 1.7} ${y}a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0Z`;
  }
  return P(c, d) + P(fl, o);
};
const FIX =
  P('c t', 'M4 24H35') +
  P(
    'b t g',
    fx((x) => 24 - 14 * f((x - 5.5) / 4), 5.5, 33.5, 40),
  ) +
  stems(1, 'c', 'fc') +
  stems(0, 'b', 'fb') +
  P('b', `M36 21L40.4 ${YT}`) +
  P('c', `M36 27L40.4 ${YB}`) +
  `<circle class="b" cx="${DX}" cy="${YT}" r="${R}"/><circle class="c" cx="${DX}" cy="${YB}" r="${R}"/>` +
  P('b', `M57.6 ${YT}H80M60 ${YT}L80 ${YB}`) +
  P('c', `M57.6 ${YB}H80M60 ${YB}L80 ${YT}`) +
  P('c t', 'M84 21H116M84 44H116');
export function art(t: number): string {
  /* 1 秒ごとに次の k へ。終わりの 0.3 秒で矢印が移る。止まっている絵は k = 1 */
  const q = mod(t, loop),
    n = Math.floor(q + 1e-9),
    w = Math.max(0, (q - n - 0.7) / 0.3),
    e = (1 - Math.cos(Math.PI * w)) / 2,
    k0 = (n + 1) % 4,
    k1 = (n + 2) % 4,
    mix = (v: [number, number][]): [number, number] => [
      v[k0][0] + (v[k1][0] - v[k0][0]) * e,
      v[k0][1] + (v[k1][1] - v[k0][1]) * e,
    ],
    on = e < 0.5 ? k0 : k1;
  let hit = '',
    rest = '';
  for (const [j, row] of X.entries())
    for (const [k, v] of row.entries()) {
      const h = r1(Math.max(1, v * XM)),
        d = `M${84.5 + k * 8} ${j ? 44 : 21}v${-h}h6.5v${h}Z`;
      if (k === on) hit += d;
      else rest += d;
    }
  return (
    FIX +
    arrow(YT, mix(E), 'b', 'fb') +
    arrow(YB, mix(O), 'c', 'fc') +
    `<g opacity=".55">${P('fc', rest)}</g>` +
    P('fa', hit) +
    P('a', 'M72 6h5M74.5 3.5v5M72 42.5h5')
  );
}
