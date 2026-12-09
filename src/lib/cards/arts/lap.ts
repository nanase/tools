import { clamp } from '../../num/clamp';
import { fx, P, r1, TAU } from '../draw';

export const loop = 4;

/* ラプラス変換: s 平面の点が左右に動き、その点が表す波 Re e^{st} の縮み方が変わる（1 秒に 12 コマ） */
export function art(t: number): string {
  const k = Math.floor(t * 12 + 1e-9) / 12,
    sg = -0.25 - 0.2 * Math.cos((TAU * k) / 4),
    px = r1(26 + 16 * sg),
    tt = (x: number) => ((x - 46) / 70) * 5,
    env = (x: number) => clamp(18 * Math.exp(sg * tt(x)), 0, 20);
  return (
    P('c t', 'M4 24H40M26 44V4') +
    `<circle class="fa" cx="${px}" cy="9" r="3.2"/><circle class="fa" cx="${px}" cy="39" r="3.2"/>` +
    P('c t', 'M46 24H116') +
    P('c d t', fx((x) => 24 - env(x), 46, 116, 40) + fx((x) => 24 + env(x), 46, 116, 40).replace('M', 'M')) +
    P(
      'a',
      fx((x) => 24 - env(x) * Math.cos(5 * tt(x)), 46, 116, 140),
    )
  );
}
