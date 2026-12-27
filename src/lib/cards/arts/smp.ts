import { fx, gbDot, P, r1, TAU } from '../draw';

export const loop = 5;

/* 標本化定理: 上が原音とサンプル、下が同じサンプルから復元した波。サンプリング周波数が原音の周波数の 2 倍を下回ると、
   復元されるのは fs − f の低い波になる。止まっている絵は fs = 1.2 f */
const N = 6,
  X0 = 5,
  W = 111;
export function art(t: number): string {
  const q = 1.9 - 0.7 * Math.cos((TAU * t) / loop),
    f = N / W,
    fs = q * f,
    g = q < 2 ? fs - f : f,
    at =
      (k: number, c: number) =>
      (x: number): number =>
        c - 8.5 * Math.cos(TAU * k * (x - X0)),
    up = at(f, 12.5),
    dn = at(g, 35.5);
  let link = '',
    a = '',
    b = '';
  for (let x = X0; x <= X0 + W + 0.01; x += 1 / fs) {
    link += `M${r1(x)} ${r1(up(x))}V${r1(dn(x))}`;
    a += gbDot('fb', x, up(x), 2);
    b += gbDot('fa', x, dn(x), 2);
  }
  return P('c t', link) + P('b', fx(up, X0, X0 + W, 150)) + P('a', fx(dn, X0, X0 + W, 90)) + a + b;
}
