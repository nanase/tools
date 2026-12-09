import { fx, P, TAU } from '../draw';

export const loop = TAU / 1.6;

/* PID 制御: 減衰比が変わり、行き過ぎが増減する */
export function art(t: number): string {
  const z = 0.32 + 0.22 * Math.sin(t * 1.6),
    w = 0.17,
    q = Math.sqrt(1 - z * z);
  const y = (x: number): number => {
    const u = x - 18;
    return u < 0 ? 40 : 40 - 23 * (1 - Math.exp(-z * w * u) * (Math.cos(w * q * u) + (z / q) * Math.sin(w * q * u)));
  };
  return P('c d', 'M4 17H116') + P('a', fx(y, 4, 116, 112));
}
