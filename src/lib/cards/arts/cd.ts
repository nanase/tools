/** CD: 左に回るディスク、右に読んでいる所の拡大。並んだピットの上を光の点が通り、戻る光の強さが波になる */
import { fx, mod, P, r1, TAU } from '../draw';

export const loop = 4;
/** ピットと、その間の長さ [ビット]。CD の決まりどおり、どれも 3 以上にする */
const RUNS = [3, 4, 6, 3, 4, 3];
/** 1 ビットの幅と、並びの 1 周の長さ */
const BIT = 3.4,
  LEN = RUNS.reduce((a, b) => a + b) * BIT;
const PITS = RUNS.flatMap((n, i) => {
  const x = RUNS.slice(0, i).reduce((a, b) => a + b, 0) * BIT;
  return i % 2 ? [] : [[x, x + n * BIT] as const];
});
/** 位置 x から戻る光の強さ。ピットの上で弱い */
function back(x: number): number {
  const q = mod(x, LEN),
    w = BIT * 0.62;
  let v = 1;
  for (const [a, b] of PITS)
    for (const k of [-LEN, 0, LEN]) v -= 0.5 * (Math.tanh((q - a - k) / w) - Math.tanh((q - b - k) / w));
  return v;
}
/** x0〜x1 に見えるピット。o は左の端に来る位置 */
function pits(x0: number, x1: number, o: number): string {
  let s = '';
  for (let k = Math.floor(o / LEN) - 1; k <= (o + x1 - x0) / LEN; k++)
    for (const [a, b] of PITS) {
      const p = Math.max(x0, x0 + a + k * LEN - o),
        q = Math.min(x1, x0 + b + k * LEN - o);
      if (q - p > 1.5)
        s += `<rect class="fc" x="${r1(p)}" y="10.500" width="${r1(q - p)}" height="7" rx="${r1(Math.min(3.5, (q - p) / 2))}"/>`;
    }
  return s;
}

/** ディスクの中心と半径 */
const X = 25,
  Y = 24,
  R = 21.5;
const at = (a: number, r: number): string => `${r1(X + r * Math.cos(a))} ${r1(Y + r * Math.sin(a))}`;
/** ディスクに映る虹の色。明かりの向きで決まるので、ディスクが回っても動かない */
const shine = (a: number, w: number, cls: string, o: number): string =>
  `<g opacity="${o}">${P(cls, `M${at(a - w, 8)}L${at(a - w, R)}A${R} ${R} 0 0 1 ${at(a + w, R)}L${at(a + w, 8)}A8 8 0 0 0 ${at(a - w, 8)}Z`)}</g>`;
const DISC =
  shine(-2.2, 0.2, 'fa', 0.75) +
  shine(-1.82, 0.18, 'fb', 0.7) +
  shine(0.94, 0.2, 'fa', 0.75) +
  shine(1.32, 0.18, 'fb', 0.7) +
  `<circle class="c" cx="${X}" cy="${Y}" r="${R}"/><circle class="fs" cx="${X}" cy="${Y}" r="7.500"/><circle class="c" cx="${X}" cy="${Y}" r="2.800"/>`;
/** 拡大の左の端・光の点・右の端 */
const LEFT = 56,
  SPOT = 86,
  RIGHT = 117;

export function art(t: number): string {
  const u = t / loop,
    o = u * LEN;
  let s = DISC;
  /* 回っているのが分かるマーク */
  for (let i = 0; i < 3; i++) {
    const a = 0.2 - (u + i / 3) * TAU;
    s += P('c t', `M${at(a, 14.8)}A14.800 14.800 0 0 1 ${at(a + 0.9, 14.8)}`);
  }
  s +=
    P('c t', `M39.800 24L${LEFT} 4M39.800 24L${LEFT} 44`) +
    '<circle class="ka" cx="39.800" cy="24" r="2.200"/>' +
    P('fs', `M${LEFT} 4H${RIGHT}V44H${LEFT}Z`) +
    pits(LEFT + 1.5, RIGHT - 1.5, o + 1.5) +
    `<g opacity="${r1(0.25 + 0.2 * back(o + SPOT - LEFT))}"><circle class="ka" cx="${SPOT}" cy="14" r="5.800"/></g><circle class="ka" cx="${SPOT}" cy="14" r="3.200"/>`;
  return (
    s +
    P(
      'a',
      fx((x) => 39 - 12 * back(o + x - LEFT), LEFT + 2, RIGHT - 2, 48),
    )
  );
}
