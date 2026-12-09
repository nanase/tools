import { fx, P, r1, TAU } from '../draw';

export const loop = 3;

/* PCM: 波を決まった位置で測って丸めた階段。波が流れると階段の高さが変わる */
export function art(t: number): string {
  const w = (x: number) => Math.sin(TAU * (x / 56 - t / 3)),
    y = (v: number) => r1(24 - 18 * v);
  let st = '';
  for (let k = 0; k <= 16; k++) {
    const x = 4 + 7 * k,
      Y = y(Math.round(w(x) * 4) / 4);
    st += k ? `H${x}V${Y}` : `M${x} ${Y}`;
  }
  return (
    P(
      'b t',
      fx((x) => y(w(x)), 4, 116, 56),
    ) + P('a', st)
  );
}
