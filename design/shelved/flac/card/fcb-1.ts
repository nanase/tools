import { ease, fx, mod, P, r1 } from '../draw';

export const loop = 5;

/* FLAC: 波の入った四角が横に縮み、元の幅へ戻る。中の波は 1 つも欠けない。点線は元の大きさ */
const g = (x: number): number => 0.62 * Math.sin(x * 21) * (0.45 + 0.55 * Math.sin(x * 3.1)) + 0.3 * Math.sin(x * 47 + 1);
export function art(t: number): string {
  const u = mod(t / loop + 0.3, 1),
    k = u < 0.5 ? ease((u - 0.12) / 0.3) : 1 - ease((u - 0.62) / 0.3),
    w = 104 - 62 * k,
    x0 = 60 - w / 2,
    y0 = 7,
    h = 34,
    c = y0 + h / 2;
  return (
    P('c d', `M8 ${y0}H112V${y0 + h}H8Z`) +
    P('hd', `M${r1(x0)} ${y0}h${r1(w)}v${h}h${r1(-w)}Z`) +
    P('fa', `M${r1(x0)} ${y0}h${r1(w)}v${h}h${r1(-w)}Z`, ` opacity="${r1(0.1 + 0.25 * k)}"`) +
    P('a', `M${r1(x0)} ${y0}h${r1(w)}v${h}h${r1(-w)}Z`) +
    P('b', fx((x) => c - 14 * g((x - x0) / w), x0 + 3, x0 + w - 3, 90))
  );
}
