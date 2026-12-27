import { ease, mod, P, pl, r1 } from '../draw';

export const loop = 6;

/* 波形と音色: 矩形波・のこぎり波・三角波の順に移っていく波形と、その倍音のバー。倍音の高さは、小さな絵で見えるように
   振幅の 0.6 乗にした */
type Shape = readonly [rise: number, top: number, fall: number];
const SHAPES: readonly Shape[] = [
  [0, 0.5, 0],
  [1, 0, 0],
  [0.5, 0, 0.5],
];
const X0 = 4,
  W = 112,
  /** 周期の数 */
  CYC = 3,
  CY = 13.5,
  AMP = 9.5,
  BASE = 45,
  BARS = 14;
const sinc = (x: number): number => (x ? Math.sin(Math.PI * x) / (Math.PI * x) : 1);
/** 台形の k 番目の倍音の振幅（ページの「動作原理と式」と同じ式） */
const amp = ([r, h, f]: Shape, k: number): number => {
  const q = 2 * Math.PI * k * (h + (r + f) / 2),
    a = sinc(k * r),
    b = sinc(k * f);
  return (2 / (Math.PI * k)) * Math.hypot(a - b * Math.cos(q), b * Math.sin(q));
};
export function art(t: number): string {
  const p = mod((t / loop) * SHAPES.length, SHAPES.length),
    i = Math.floor(p),
    u = ease((p - i - 0.45) / 0.55),
    from = SHAPES[i],
    to = SHAPES[(i + 1) % SHAPES.length],
    s = from.map((v, k) => v + (to[k] - v) * u) as unknown as Shape,
    [r, h, f] = s,
    pts: [number, number][] = [];
  for (let c = 0; c < CYC; c++)
    for (const [x, y] of [
      [0, -1],
      [r, 1],
      [r + h, 1],
      [r + h + f, -1],
      [1, -1],
    ])
      pts.push([X0 + ((c + x) * W) / CYC, CY - y * AMP]);
  let bars = '';
  for (let k = 1; k <= BARS; k++) {
    const v = 19 * (amp(s, k) / 1.2733) ** 0.6,
      x = X0 + ((k - 0.5) * W) / BARS;
    if (v > 0.6) bars += `M${r1(x - 2.4)} ${BASE}V${r1(BASE - v)}h4.8V${BASE}Z`;
  }
  return P('fb', bars) + P('c t', `M${X0} ${BASE}H${X0 + W}`) + P('a w', pl(pts));
}
