import { fx, hn, mod, P, r1 } from '../draw';

export const loop = 4;

/* 雑音除去と圧縮: 走査線の左は雑音の消えた波形、右は雑音入り。下の係数は閾値の帯より小さいものが左から消える */
export function art(t: number): string {
  /* 止まっているときは走査線が真ん中 */
  const xs = 4 + 112 * mod(t / 4 + 0.5, 1),
    s = (x: number) =>
      Math.exp(-(((x - 38) / 9) ** 2)) * Math.sin(x * 1.3) +
      0.6 * Math.exp(-(((x - 84) / 14) ** 2)) * Math.sin(x * 0.55),
    wave = (x0: number, x1: number, nz: number) =>
      x1 - x0 < 1
        ? ''
        : fx((x) => 15 - 10 * (s(x) + nz * (hn(Math.round(x * 2)) - 0.5)), x0, x1, Math.ceil((x1 - x0) * 2));
  let keep = '',
    drop = '';
  for (let i = 0; i < 28; i++) {
    const x = 6 + i * 4,
      /* 大きい係数は波の山の所だけ */
      v = 13 * Math.abs(s(x)) + 3 * hn(i + 50),
      seg = `M${x} 45V${r1(45 - v)}`;
    if (v > 5.5) keep += seg;
    else if (x > xs) drop += seg;
  }
  return (
    P('fc', `M4 ${45 - 5.5}H116V45H4Z`) +
    P('c t', 'M4 45H116') +
    (drop ? P('c g', drop) : '') +
    P('a', keep) +
    P('c g', wave(xs, 116, 0.9)) +
    P('a', wave(4, xs, 0)) +
    P('c d', `M${r1(xs)} 3V47`)
  );
}
