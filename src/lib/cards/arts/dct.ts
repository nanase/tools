/** 写真を変換した結果の対比。DFT は真ん中から十字に、DCT は左上の角から広がる */
import { ease, mod, P } from '../draw';

export const loop = 5;
const S = 40,
  H = S / 2;
const box = (x: number, s: string): string =>
  `<g transform="translate(${x} 4)">${P('fs', `M0 0H${S}V${S}H0Z`)}${s}</g>`;
const spike = (l: number, w: number): string =>
  `M${H} ${H - l}L${H + w} ${H - w}L${H + l} ${H}L${H + w} ${H + w}L${H} ${H + l}L${H - w} ${H + w}L${H - l} ${H}L${H - w} ${H - w}Z`;
const RAD = [6, 13, 21, 30];
export function art(t: number): string {
  const u = mod(t, loop);
  /* 弱くした輪が内側から順に灯る。止まっているときはすべて灯っている */
  const lit = (i: number): number => (u < 0.01 ? 1 : 1 - ease(u / 0.3) + ease((u - 0.5 - 0.5 * i) / 0.5));
  const a = RAD.map(
    (r, i) =>
      `<circle class="fa" cx="${H}" cy="${H}" r="${(r * 0.6).toFixed(1)}" opacity="${(0.17 * Math.min(1, lit(i))).toFixed(2)}"/>`,
  ).join('');
  const b = RAD.map((r, i) =>
    P(
      'fb',
      `M0 0H${r * 1.2}A${r * 1.2} ${r * 1.2} 0 0 1 0 ${r * 1.2}Z`,
      ` opacity="${(0.22 * Math.min(1, lit(i))).toFixed(2)}"`,
    ),
  ).join('');
  const l = 5 + (H - 5.6) * Math.min(1, lit(2));
  return (
    box(14, `${a + P('fa', spike(l, 1.7))}<circle class="fa" cx="${H}" cy="${H}" r="3.6"/>`) +
    box(66, b + P('fb', 'M0 0H6A6 6 0 0 1 0 6Z'))
  );
}
