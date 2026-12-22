import { mod, P, pl, r1, TAU } from '../draw';

export const loop = 5;

/* ウェーブレット変換: 上は1 オクターブずつ高く短くなる 4 つの音。下は 4 オクターブの濃淡で、
   高い段ほどマスの幅が狭い。濃さは、マスの中心に置いた Morlet と信号の似ている度合い（畳み込みの大きさ） */
const env = (x: number, c: number, w: number): number => Math.exp(-(((x - c) / w) ** 4));
const sig = (x: number): number =>
  0.95 * env(x, 24, 21) * Math.sin((TAU * (x - 4)) / 28) +
  0.9 * env(x, 59, 13) * Math.sin((TAU * x) / 14) +
  0.9 * env(x, 83, 9) * Math.sin((TAU * x) / 7.2) +
  env(x, 103, 6.5) * Math.sin((TAU * x) / 3.6);
const ROWS = [
  /* 段の周期・マスの数（上が高い） */
  [3.6, 32],
  [7.2, 16],
  [14, 8],
  [28, 4],
] as const;
/** マス: [右端の x, 濃さの段 0〜3, 形] */
const CELL: [number, number, string][] = [];
const V: number[][] = ROWS.map(([T, n]) =>
  Array.from({ length: n }, (_, i) => {
    const c = 4 + ((i + 0.5) * 112) / n,
      s = 0.85 * T;
    let re = 0,
      im = 0;
    for (let x = c - 3 * s; x <= c + 3 * s; x += 0.3) {
      const g = Math.exp(-0.5 * ((x - c) / s) ** 2) * sig(x);
      re += g * Math.cos((TAU * (x - c)) / T);
      im += g * Math.sin((TAU * (x - c)) / T);
    }
    return Math.hypot(re, im) / s;
  }),
);
const MX = Math.max(...V.flat());
for (const [j, row] of V.entries())
  for (const [i, v] of row.entries()) {
    const w = 112 / row.length,
      q = v / MX;
    CELL.push([
      4 + (i + 1) * w,
      q > 0.68 ? 3 : q > 0.38 ? 2 : q > 0.16 ? 1 : 0,
      `M${r1(4 + i * w)} ${r1(17.5 + j * 7)}h${r1(w - 0.8)}v6.2h${r1(0.8 - w)}Z`,
    ]);
  }
const OP = [0, 0.3, 0.62, 1];
const SIG: [number, number][] = [];
for (let x = 4; x <= 116; x += 0.6) SIG.push([x, 9.3 - 5.6 * sig(x)]);
const BACK = `<g opacity=".22">${P('fc', CELL.map((c) => c[2]).join(''))}</g>`;
export function art(t: number): string {
  /* 0〜0.5 s で薄れ、0.5〜4.3 s で左から埋める */
  const u = mod(t, loop),
    x = u < 0.5 ? 117 : Math.min(117, 4 + ((u - 0.5) / 3.8) * 113),
    fade = u < 0.5 ? 1 - u / 0.5 : 1;
  let s = '';
  for (let k = 1; k < 4; k++) {
    let d = '';
    for (const c of CELL) if (c[1] === k && c[0] <= x + 0.5) d += c[2];
    if (d) s += P('fa', d, ` opacity="${r1(OP[k] * fade * 100) / 100}"`);
  }
  return BACK + s + P('b', pl(SIG)) + (x < 116.5 && u >= 0.5 ? P('c t', `M${r1(x)} 3V45`) : '');
}
