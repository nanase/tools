import { P, r1, TAU } from '../draw';

export const loop = 12.8;

/* 土星: 傾いた環の奥と手前で本体をはさみ、環の傾きがゆっくり開いて閉じる。衛星が環の外を行き来する */
export function art(t: number): string {
  const cx = 60,
    cy = 24,
    R = 10;
  const open = 0.1 + 0.28 * Math.abs(Math.sin((TAU * t) / 12.8));
  const ring = (rx: number, half: 0 | 1) =>
    `M${r1(cx - rx)} ${cy}A${rx} ${r1(rx * open)} 0 0 ${half} ${r1(cx + rx)} ${cy}`;
  const MO: [number, number, number][] = [
    [31, 3.2, 0.4],
    [42, 6.4, 2.6],
    [53, 12.8, 4.6],
  ];
  let back = '',
    front = '';
  for (const [a, p, ph] of MO) {
    const u = (TAU * t) / p + ph,
      x = cx + a * Math.cos(u),
      y = cy + a * open * 0.5 * Math.sin(u);
    const dot = `<circle class="fc" cx="${r1(x)}" cy="${r1(y)}" r="1.7"/>`;
    if (Math.sin(u) > 0) front += dot;
    else back += dot;
  }
  return (
    back +
    P('c', ring(24, 1)) +
    P('c t', ring(18, 1)) +
    `<ellipse class="fa" cx="${cx}" cy="${cy}" rx="${R}" ry="${r1(R * 0.9)}"/>` +
    P('c', ring(24, 0)) +
    P('c t', ring(18, 0)) +
    front
  );
}
