import { P, r1, TAU } from '../draw';

export const loop = TAU / 0.7;

/* 極と零点: 極の対が単位円の近くを動く */
export function art(t: number): string {
  const ang = (3 * Math.PI) / 4 + 0.32 * Math.sin(t * 1.4),
    r = 18 - 2 * (1 - Math.cos(t * 2.1)),
    x = r1(60 + r * Math.cos(ang)),
    y = r * Math.sin(ang);
  return (
    P('c d', 'M32 24H88M60 2V46') +
    '<circle class="c" cx="60" cy="24" r="18"/>' +
    P('a', 'M66 12L72 18M66 18L72 12M66 30L72 36M66 36L72 30') +
    `<circle class="b" cx="${x}" cy="${r1(24 - y)}" r="3.5"/><circle class="b" cx="${x}" cy="${r1(24 + y)}" r="3.5"/>`
  );
}
