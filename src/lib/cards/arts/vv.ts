import { fx, mod, P, r1, TAU } from '../draw';

export const loop = 4;

/*
 * VVVF: 基本波とキャリアを比べて、出力のオン・オフを左から順に作る。止まっているときは 1 周期を描き終えた絵。
 * 図柄が小さいので倍率は 9 倍に固定し、速度で変えない。1 周は 4 秒で、36 コマで描く（12 コマ/秒）
 */
export function art(t: number): string {
  const w = mod(t, 4),
    end = w < 0.6 ? 1 : Math.min(1, Math.floor((w - 0.6) * 12) / 36),
    tr = (x: number): number => {
      const q = x - Math.floor(x);
      return q < 0.25 ? 4 * q : q < 0.75 ? 2 - 4 * q : 4 * q - 4;
    },
    y = (v: number): number => 15 - 11 * v,
    X0 = 4,
    W = 112;
  let out = '',
    prev: boolean | null = null;
  const lim = Math.floor(480 * end);
  for (let k = 0; k <= lim; k++) {
    const u = k / 480,
      on = 0.8 * Math.sin(TAU * u) >= -tr(9 * u),
      x = r1(X0 + W * u),
      yy = on ? 31 : 44;
    if (prev === null) out += `M${x} ${yy}`;
    else if (on !== prev) out += `H${x}V${yy}`;
    prev = on;
  }
  if (lim > 0) out += `H${r1(X0 + (W * lim) / 480)}`;
  return (
    P(
      'c t',
      fx((x) => y(-tr((9 * (x - X0)) / W)), X0, X0 + W, 144),
    ) +
    P(
      'b',
      fx((x) => y(0.8 * Math.sin((TAU * (x - X0)) / W)), X0, X0 + W, 48),
    ) +
    P('a', out)
  );
}
