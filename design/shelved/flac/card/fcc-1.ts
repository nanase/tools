import { fx, mod, P, r1, TAU } from '../draw';

export const loop = 6;

/* FLAC: 上から、予測した波（灰）、残り（黄）、足して戻した波（青）。予測が当たるようになると残りが小さくなる */
const s = (x: number): number => 0.7 * Math.sin(x) + 0.3 * Math.sin(2.7 * x + 1),
  n = (x: number): number => 0.6 * Math.sin(7.3 * x) + 0.4 * Math.sin(11.9 * x + 2);
export function art(t: number): string {
  const p = (TAU * t) / loop,
    a = 0.42 + 0.3 * Math.cos(p + 2.2),
    ph = 2 * TAU * mod(t / loop, 1),
    q = (x: number): number => ((x - 22) / 92) * 14,
    r = (x: number): number => a * n(q(x)) * (0.6 + 0.4 * Math.sin(q(x) * 0.9 + ph)),
    v = (x: number): number => s(q(x));
  return (
    P('fa', 'M4 17.5H116V30.5H4Z', ' opacity=".16"') +
    P('c', fx((x) => 9 - 6 * (v(x) - r(x)), 22, 114, 130)) +
    P('a', fx((x) => 24 - 6 * r(x), 22, 114, 130)) +
    P('b', fx((x) => 39.5 - 6 * v(x), 22, 114, 130)) +
    P('c', `M8 24h8M12 20v8M8 37.8h8M8 41.2h8`) +
    P('c t', `M4 17.5H116M4 ${r1(30.5)}H116`)
  );
}
