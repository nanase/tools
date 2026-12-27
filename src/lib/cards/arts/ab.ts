/** ABS: 上から見た 2 台。上は車輪が止まってまっすぐ滑り、樽にぶつかって止まる。下は止まりながらよける */
import { ease, mod, P, pl, r1 } from '../draw';

export const loop = 4;

const Y0 = 11,
  Y1 = 26,
  X0 = 8,
  /** 止まる位置（車の前の端）と、積んだ樽の手前の面 */
  XA = 92,
  XB = 87,
  OB = 72,
  R = 3.4;
/** 積んだ樽（面からの位置） */
const PILE = [
  [0, -3.6],
  [0, 3.6],
  [7.6, 0],
] as const;
/** 上から見た車。右が前 */
const car = (x: number, y: number, a: number, c: string): string =>
  `<g transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(a)}) scale(.9)">${P(c, 'M-17 -5Q-19 -5 -19 -3V3Q-19 5 -17 5H-3Q0 4.6 0 0Q0 -4.6 -3 -5Z')}${P('hd', 'M-6.5 -3.8L-4.2 -3Q-3.4 0 -4.2 3L-6.5 3.8ZM-15.5 -3.2H-14V3.2H-15.5Z')}</g>`;
/** 上から見た樽 */
const drum = (x: number, y: number): string =>
  `<circle class="fa" cx="${r1(x)}" cy="${r1(y)}" r="${R}"/><circle class="hd" cx="${r1(x)}" cy="${r1(y)}" r="2.3"/><circle class="fa" cx="${r1(x)}" cy="${r1(y)}" r="1.6"/>`;
/** よける道筋 */
const way = (x: number): number => Y1 + 14.4 * ease((x - 36) / 32);
/** 同じ速さから、止まる位置までの長さに合わせて遅くなる */
const run = (u: number, end: number): number =>
  X0 + (end - X0) * (1 - (1 - Math.min(1, (u * (XB - X0)) / (end - X0))) ** 2);
/** 上の車が樽に届く時刻 */
const HIT = ((XA - X0) / (XB - X0)) * (1 - Math.sqrt(1 - (OB - X0) / (XA - X0)));
/** ぶつかった瞬間の、ぎざぎざの形。長い角と短い角を交互に並べる */
const burst = (r: number, c: string): string =>
  P(
    c,
    `M${Array.from({ length: 20 }, (_, i) => {
      const a = ((i + 0.5) * Math.PI) / 10,
        q = r * (i % 2 ? 0.6 : i % 4 ? 0.86 : 1);
      return `${r1(q * Math.cos(a) * 1.12)} ${r1(q * Math.sin(a))}`;
    }).join('L')}Z`,
  );
export function art(t: number): string {
  const u = mod(t + 1.95, loop) / 2.3,
    hit = u >= HIT,
    xa = hit ? OB + 1 : run(u, XA),
    xb = run(u, XB),
    a = (Math.atan2(way(xb) - way(xb - 9), 9) * 180) / Math.PI,
    /* 一度大きくなってから、決まった大きさで残る */
    f = Math.min(1, (u - HIT) / 0.09),
    k = f < 1 ? 0.35 + 0.85 * f : 1 + 0.2 * Math.max(0, 1 - (u - HIT - 0.09) / 0.07),
    fade = u > 1.58 ? Math.max(0, 1 - (u - 1.58) / 0.12) : Math.min(1, u * 9),
    tr: [number, number][][] = [[], []];
  const pile = (y: number): string => PILE.map(([dx, dy]) => drum(OB + R + dx, y + dy)).join('');
  for (let x = 24; x <= xb - 15; x += 3) for (const [i, s] of [-3.1, 3.1].entries()) tr[i].push([x, way(x) + s]);
  return (
    P('c', 'M2 1.5H118M2 45.5H118') +
    P('c t d', 'M2 19.5H56') +
    /* マークに隠れる手前の 2 つは、切れ端が残らないように消す */
    (hit && f >= 1 ? '' : pile(Y0)) +
    pile(Y1) +
    `<g style="opacity:${r1(fade)}">` +
    (xa > 42 ? P('c w', `M24 ${Y0 - 3.1}H${r1(xa - 15)}M24 ${Y0 + 3.1}H${r1(xa - 15)}`, ' style="opacity:.6"') : '') +
    (tr[0].length > 1 ? P('b d', pl(tr[0]) + pl(tr[1])) : '') +
    car(xa, Y0, 0, 'fr') +
    /* マークは当たった位置に大きく出し、奥の樽と下の車線の樽は手前に残す */
    (hit
      ? `<g transform="translate(${OB + 3.4} ${Y0}) scale(${r1(k * 100) / 100})">${burst(11.6, 'hd')}${burst(10.4, 'fa')}${burst(7.2, 'hd')}${burst(5.2, 'fr')}</g>${pile(Y1)}`
      : '') +
    car(xb, way(xb), a, 'fb') +
    '</g>'
  );
}
