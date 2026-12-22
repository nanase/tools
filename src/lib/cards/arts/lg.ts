import { mod, P } from '../draw';

export const loop = 4;

/** スイッチの中の数字（中心 x, y） */
const num = (v: boolean, x: number, y: number): string =>
  v
    ? P('a w', `M${x - 2.6} ${y - 2.6}L${x + 0.6} ${y - 5}V${y + 5}`)
    : `<rect class="c" x="${x - 2.8}" y="${y - 4.8}" width="5.6" height="9.6" rx="2.8"/>`;

/* 論理ゲート: 左の 2 つが入力のスイッチ、中央が AND（MIL 記号）、右が出力のランプ。1 の線と部品は黄、0 は灰。
   入力は 11 → 01 → 00 → 10 の順に替わる */
export function art(t: number): string {
  const k = mod(Math.floor(t + 1e-9), 4),
    a = k === 0 || k === 3,
    b = k < 2,
    y = a && b,
    G = 'M42 4H62A20 20 0 0 1 62 44H42Z';
  const sw = (v: boolean, cy: number): string =>
    P(v ? 'a w' : 'c', `M20 ${cy}H42`) +
    `<rect class="hd" x="4" y="${cy - 8}" width="16" height="16" rx="3"/>` +
    (v ? `<rect class="fa" x="4" y="${cy - 8}" width="16" height="16" rx="3" opacity=".25"/>` : '') +
    `<rect class="${v ? 'a' : 'c'}" x="4" y="${cy - 8}" width="16" height="16" rx="3"/>` +
    num(v, 12, cy);
  return (
    sw(a, 13) +
    sw(b, 35) +
    P(y ? 'a w' : 'c', 'M82 24H95') +
    P('hd', G) +
    P(y ? 'fa' : 'fc', G, ` style="opacity:${y ? 0.35 : 0.15}"`) +
    P('c w', G) +
    (y ? '<circle class="fa" cx="105" cy="24" r="11" opacity=".3"/>' : '') +
    `<circle class="${y ? 'fa' : 'hd'}" cx="105" cy="24" r="8.5"/><circle class="c" cx="105" cy="24" r="8.5"/>`
  );
}
