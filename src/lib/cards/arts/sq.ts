import { fx, mod, P, r1 } from '../draw';

export const loop = 36 / 30;

/* タイマIC 555: 出力（周期 36、High 24）と C1 の電圧。時間が流れる */
export function art(t: number): string {
  const s = t * 30,
    p4 = mod(4 - 16 + s, 36);
  let hi = p4 < 24,
    x = 4 + (hi ? 24 - p4 : 36 - p4),
    d = `M4 ${hi ? 10 : 38}`;
  for (; x < 116; x += hi ? 24 : 12) {
    hi = !hi;
    d += `H${r1(x)}V${hi ? 10 : 38}`;
  }
  d += 'H116';
  const v = (x: number): number => {
    const p = mod(x - 16 + s, 36);
    return p < 24 ? 1 - (2 / 3) * 2 ** (-p / 24) : (2 / 3) * 2 ** (-(p - 24) / 12);
  };
  return (
    P('a', d) +
    P(
      'b',
      fx((x) => 31 - 42 * (v(x) - 1 / 3), t ? 4 : 16, 116, t ? 112 : 100),
    )
  );
}
