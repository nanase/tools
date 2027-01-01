/* タッチパネル: 上から見たガラス。指のまわりの電極が光る */
import { P, r1, TAU } from '../draw';

export const loop = 6;
const at = (o: number, s: string): string => (o < 0.03 ? '' : `<g opacity="${r1(Math.min(1, o) * 10) / 10}">${s}</g>`);
export function art(t: number): string {
  const p = 12,
    u = (t / loop) * TAU,
    X = 62 + 34 * Math.sin(u),
    Y = 20 + 4 * Math.sin(2 * u);
  let d = '',
    s = '';
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 4; j++) d += `M${i * p - 5.2} ${j * p}l5.2-5.2 5.2 5.2-5.2 5.2z`;
  s += `<g opacity=".5">${P('b t', d)}</g>`;
  for (let i = 0; i <= 20; i++)
    for (let j = 0; j <= 8; j++) {
      if ((i + j) % 2) continue;
      const x = (i * p) / 2,
        y = (j * p) / 2,
        v = Math.exp(-((X - x) ** 2 + (Y - y) ** 2) / 170);
      s += at(v, P('fa', `M${x - 5} ${y}l5-5 5 5-5 5z`));
    }
  /* 指の形は shape.ts の上から見た輪郭と爪に合わせ、1 mm を 1.8 とする */
  const q = (x: number, y: number): string => `${r1(X + x)} ${r1(Y + y)}`,
    side = (m: number): string =>
      `${q(m * 14.4, 3.6)}C${q(m * 14.3, 11)} ${q(m * 13.4, 17)} ${q(m * 13.6, 23)}S${q(m * 14.2, 28)} ${q(m * 13.4, 40)}`;
  const top = `C${q(-14.4, -7)} ${q(-7.6, -13.7)} ${q(0, -13.7)}S${q(14.4, -7)} ${q(14.4, 3.6)}`,
    L = `M${q(-13.4, 40)}S${q(-14.3, 29)} ${q(-13.6, 23)}S${q(-14.4, 11)} ${q(-14.4, 3.6)}${top}${side(1).slice(side(1).indexOf('C'))}`;
  const n = `M${q(-7.7, -8.7)}C${q(-5, -12.8)} ${q(5, -12.8)} ${q(7.7, -8.7)}C${q(9.6, -4)} ${q(9.7, 0)} ${q(9, 2)}C${q(8, 5.2)} ${q(4.6, 6.4)} ${q(0, 6.4)}S${q(-8, 5.2)} ${q(-9, 2)}C${q(-9.7, 0)} ${q(-9.6, -4)} ${q(-7.7, -8.7)}Z`,
    c = `M${q(-5, 20.6)}Q${q(0.6, 20.4)} ${q(6.4, 20.4)}M${q(-8.8, 24)}Q${q(0, 25)} ${q(8.4, 23.8)}`;
  return `${s}<g opacity=".7">${P('hd', `${L}Z`)}</g>${P('c', L)}${P('c t', n)}${P('c t', c)}`;
}
