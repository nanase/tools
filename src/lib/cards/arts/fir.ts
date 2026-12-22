import { gbDot, mod, P, pl, r1, TAU } from '../draw';

export const loop = 4;

const FC = 0.15,
  NP = 112;
const SEQ = [7, 8, 9, 8, 7, 6, 5, 4, 3, 4, 5, 6];
const h = (n: number): number => (n ? Math.sin(TAU * FC * n) / (Math.PI * n) : 2 * FC);
/** 片側 m 本（全部で 2m + 1 本）で打ち切った低域通過の、符号つきの振幅 */
const AMP = Array.from({ length: 10 }, (_, m) =>
  Array.from({ length: NP + 1 }, (_, i) => {
    let s = h(0);
    for (let n = 1; n <= m; n++) s += 2 * h(n) * Math.cos((Math.PI * i * n) / NP);
    return s;
  }),
);
/** −44 dB までの y。符号の変わり目（零点）に近いほうの点は下端に置く */
const shape = (amp: number[]): [number, number][] =>
  amp.map((s, i) => {
    const zero = [i - 1, i + 1].some((k) => amp[k] !== undefined && amp[k] * s < 0 && Math.abs(s) <= Math.abs(amp[k]));
    return [4 + i, zero ? 44 : Math.min(44, 9 - 16 * Math.log10(Math.abs(s) + 1e-6))];
  });

/* FIR フィルタ: sinc を矩形窓で打ち切った低域通過。係数を左右に 1 本ずつ増やすと、阻止域の山が増えて
   幅が狭まり、遮断が急になる。横は 0 から fs/2、縦は dB。増減する両端の係数は 0.12 秒で伸び縮みし、
   特性はその途中の係数で計算する */
export function art(t: number): string {
  const u = mod(t, loop) * 3,
    k = Math.floor(u + 1e-9),
    f = Math.min(1, Math.max(0, (u - k - 0.64) / 0.36)),
    m = SEQ[k],
    m1 = SEQ[(k + 1) % 12],
    a = AMP[m],
    b = AMP[m1],
    d = pl(shape(a.map((v, i) => v + (b[i] - v) * f)));
  let st = '',
    dots = '';
  const top = f > 0 ? Math.max(m, m1) : m;
  for (let n = -top; n <= top; n++) {
    /* 両端の 1 本ずつだけが途中の高さになる */
    const g = Math.abs(n) <= Math.min(m, m1) ? 1 : m1 > m ? f : 1 - f,
      x = 87 + n * 3,
      y = 18 - (13 * g * h(n)) / h(0);
    st += `M${x} 18V${r1(y)}`;
    dots += gbDot('fb', x, y, 1.3);
  }
  return (
    P('fa', `${d}V44H4Z`, ' opacity=".3"') +
    P('a', d) +
    P('c', 'M4 44H116') +
    P('c t', 'M58 18H116') +
    P('b', st) +
    dots
  );
}
