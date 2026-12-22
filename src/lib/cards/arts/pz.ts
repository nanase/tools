import { gbDot, mod, P, pl, r1, TAU } from '../draw';

export const loop = 6;

const CX = 25,
  CY = 24,
  R = 19,
  RP = 0.84,
  TP = 0.95,
  TZ = 2.2;
const P1 = [RP * Math.cos(TP), RP * Math.sin(TP)],
  Z1 = [Math.cos(TZ), Math.sin(TZ)];
/** 対数の振幅。零点は 1 本の線では負の無限大になるので下を切る */
const mag = (w: number): number => {
  let q = 0;
  for (const s of [1, -1]) {
    q += Math.log(Math.hypot(Math.cos(w) - Z1[0], Math.sin(w) - s * Z1[1]) + 1e-9);
    q -= Math.log(Math.hypot(Math.cos(w) - P1[0], Math.sin(w) - s * P1[1]));
  }
  return q;
};
const Y = (w: number): number => Math.min(44, 25 - 8.8 * mag(w)),
  X = (w: number): number => 54 + (62 * w) / Math.PI;
const N = 80,
  CURVE = Array.from({ length: N + 1 }, (_, i): [number, number] => [X((Math.PI * i) / N), Y((Math.PI * i) / N)]);

/* 極と零点: 単位円の上の点（角度 ω）から、極への距離で割り零点への距離を掛けると振幅になる。点は ω = 0 と π の間を
   往復し、極の近くで曲線が山、零点の上で谷になる */
export function art(t: number): string {
  /* t = 0 で ω = 1.5（極を過ぎた所） */
  const w = (Math.PI * (1 - Math.cos((TAU * mod(t, loop)) / loop + Math.acos(1 - 3 / Math.PI)))) / 2,
    x = r1(CX + R * Math.cos(w)),
    y = r1(CY - R * Math.sin(w));
  let lp = '',
    lz = '',
    cr = '',
    ci = '';
  for (const s of [1, -1]) {
    const px = CX + R * P1[0],
      py = CY - s * R * P1[1],
      zx = r1(CX + R * Z1[0]),
      zy = r1(CY - s * R * Z1[1]);
    lp += `M${x} ${y}L${r1(px)} ${r1(py)}`;
    lz += `M${x} ${y}L${zx} ${zy}`;
    cr += `M${r1(px - 2.6)} ${r1(py - 2.6)}l5.2 5.2m0 -5.2l-5.2 5.2`;
    ci += `<circle class="hd" cx="${zx}" cy="${zy}" r="2.6"/><circle class="b" cx="${zx}" cy="${zy}" r="2.6"/>`;
  }
  const yc = r1(Y(w)),
    xc = r1(X(w));
  return (
    `<circle class="c" cx="${CX}" cy="${CY}" r="${R}"/>` +
    P('b t', lz) +
    P('a t', lp) +
    P('a', cr) +
    ci +
    P('fa', `${pl([[X(0), 44], ...CURVE.filter((q) => q[0] < xc), [xc, yc], [xc, 44]])}Z`, ' opacity=".25"') +
    P('c', 'M54 44H116') +
    P('a', pl(CURVE)) +
    gbDot('hd', x, y, 4) +
    gbDot('ka', x, y, 2.9) +
    gbDot('hd', xc, yc, 4) +
    gbDot('ka', xc, yc, 2.9)
  );
}
