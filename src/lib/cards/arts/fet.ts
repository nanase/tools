/** FET: ゲートに電荷がある間だけ、その下を電子が左のソースから右のドレインへ進む */
import { ease, gbDot, mod, P, r1, TAU } from '../draw';
export const loop = 3;
/** 濃さ o（0〜1）で重ねる */
const at = (o: number, s: string): string => `<g opacity="${r1(Math.max(0, Math.min(1, o)) * 10) / 10}">${s}</g>`;
const electron = (x: number, y: number, o = 1): string => at(o, gbDot('hd', x, y, 3.9) + gbDot('fb', x, y, 2.9));
/** ゲートの電圧の高さ（0〜1）。1 周の終わりに一度下がる */
const gate = (u: number): number => (u < 0.55 ? 1 : 1 - ease((u - 0.55) / 0.08) + ease((u - 0.9) / 0.1));
/** 1 周を 400 に分けた、電子が進んだ割合。1 周で 1 になる */
const STEPS = 400,
  SUM = Array.from({ length: STEPS }, (_, i) => gate((i + 0.5) / STEPS)).reduce((s, v) => [...s, s[s.length - 1] + v], [
    0,
  ]);
const gone = (u: number): number => {
  const p = u * STEPS,
    i = Math.min(STEPS - 1, Math.floor(p));
  return (SUM[i] + (SUM[i + 1] - SUM[i]) * (p - i)) / SUM[STEPS];
};
/** ソースとドレインの中で揺れる電子 */
const REST = [
  [11, 27],
  [20, 32],
  [26, 26],
  [95, 27],
  [102, 32],
  [110, 26],
];
/** チャネルの電子の数と間隔 */
const N = 6,
  GAP = 9;
export function art(t: number): string {
  const u = mod(t / loop, 1),
    on = gate(u),
    s = gone(u) * 3,
    run = Array.from({ length: N + 1 }, (_, k) => {
      const x = 33 + mod(k + s, N) * GAP;
      return electron(x, 24.4, Math.min(1, (x - 30) / 5, (90 - x) / 5) * (on > 0.5 ? 1 : on * 2));
    });
  return (
    P('fc', 'M0 20H120V48H0Z', ' style="opacity:.14"') +
    P('fb', 'M4 20H33V32Q33 38 27 38H4ZM87 20H116V38H93Q87 38 87 32Z', ' style="opacity:.28"') +
    P('b', 'M4 20V38H27Q33 38 33 32V20M116 20V38H93Q87 38 87 32V20') +
    P('c', 'M0 20H120') +
    P('fs', 'M33 4H87V16H33Z') +
    at(on, [42, 51, 60, 69, 78].map((x) => P('kr', `M${x - 2.2} 10H${x + 2.2}M${x} 7.8V12.2`)).join('')) +
    P('fc', 'M8 13H27V20H8ZM93 13H112V20H93Z') +
    REST.map(([x, y], i) => electron(x + Math.sin(TAU * u * 2 + i * 2) * 0.8, y + Math.cos(TAU * u + i) * 0.8)).join('') +
    run.join('')
  );
}
