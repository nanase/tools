import { gbDot, P, r1, TAU } from '../draw';

/* 送電: 風車から電柱の線で家へ送る。電圧の低い間は電線が熱くなって家が暗く、上げると電線が冷めて家が明るくなる */
export const loop = 6;

/** 電柱の間の電線 */
const span = (y: number, a: number, b: number): string => `M${a} ${y}Q${(a + b) / 2} ${y + 7} ${b} ${y}`;
const WIRES = span(13, 38, 59) + span(13, 59, 80);
/** 2 つの区間を通した位置 u（0〜1）の、電線の上の点 */
const on = (u: number): [number, number] => {
  const k = u < 0.5 ? 0 : 1,
    q = u * 2 - k;
  return [38 + 21 * k + 21 * q, 13 + 14 * q * (1 - q)];
};
/** 羽根 3 枚。1 周期でちょうど 2 回まわる */
const blades = (t: number): string =>
  [0, 1, 2]
    .map((k) => {
      const a = TAU * ((2 * t) / loop + k / 3) - 1.2,
        c = Math.cos(a),
        s = Math.sin(a),
        at = (d: number, w: number): string => `${r1(16 + d * c - w * s)} ${r1(17 + d * s + w * c)}`;
      return P('fs', `M${at(1, -0.6)}L${at(4, -1.5)}L${at(13, 0)}L${at(1, 0.8)}Z`);
    })
    .join('');
const PANES = 'M94 30H101V38H94ZM105 30H110.5V38H105Z';

export function art(t: number): string {
  /* heat は電線の熱さ。t = 0 では冷えていて、家が明るい */
  const heat = 0.5 - 0.5 * Math.cos((TAU * t) / loop),
    swing = Math.sin((TAU * 4 * t) / loop) * (0.02 + 0.1 * heat);
  let s =
    P('c', 'M3 45H117') +
    P('fs', 'M14.3 45L15.3 17H16.7L17.7 45Z') +
    blades(t) +
    '<circle class="fs" cx="16" cy="17" r="1.9"/>' +
    P('fs', 'M23 37H31V45H23Z') +
    P('c t', 'M25.7 39.5V42.5M28.3 39.5V42.5') +
    P('c', 'M17.5 43H23M28 37L38 14') +
    P('c w', 'M38 45V11M59 45V11M80 45V11') +
    P('c', 'M34.5 13H41.5M55.5 13H62.5M76.5 13H83.5') +
    P('a', WIRES);
  const smoke = [44, 53, 65, 74]
    .map((x, i) => P('kr t', `M${x} ${r1(9 - 1.2 * Math.sin((TAU * 5 * t) / loop + i))}q-2 -2 0 -4t0 -4`))
    .join('');
  s += `<g opacity="${r1(heat)}">${P('kr w', WIRES)}${smoke}</g>`;
  for (const u of [0.13, 0.37, 0.63, 0.87]) {
    const [x, y] = on(Math.max(0, Math.min(1, u + swing)));
    s += gbDot('hd', x, y, 2.5) + gbDot('fb', x, y, 1.8);
  }
  return (
    s +
    P('c', 'M80 16L91 24') +
    P('fs', 'M90 45V26H114V45Z') +
    `<g opacity="${r1(1 - 0.85 * heat)}">${P('fa', PANES)}</g>` +
    P('c', PANES) +
    P('fs', 'M86.5 27L102 14.5L117.5 27Z')
  );
}
