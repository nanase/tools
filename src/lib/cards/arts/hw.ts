import { mod, P, r1 } from '../draw';

export const loop = 4;

type Pt = [number, number];
const X0 = 4,
  Y0 = 3,
  C = 3,
  NC = 14;
/** 2 の書き順（マス目の座標） */
const STROKE: Pt[] = (() => {
  const p: Pt[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI * (1.08 + (1.12 * i) / 14);
    p.push([6.9 + 3.3 * Math.cos(a), 5.3 + 3.1 * Math.sin(a)]);
  }
  const [x, y] = p[14];
  for (let i = 1; i <= 9; i++) p.push([x + ((3.4 - x) * i) / 9, y + ((11 - y) * i) / 9]);
  for (let i = 1; i <= 8; i++) p.push([3.4 + (7.4 * i) / 8, 11]);
  return p;
})();
/** インクの付くマス: 列・行・書き始めてから付くまでの割合・濃さ */
const INK: [number, number, number, number][] = [];
for (let j = 0; j < NC; j++)
  for (let i = 0; i < NC; i++) {
    let v = 0,
      at = 1;
    STROKE.forEach(([x, y], k) => {
      const q = Math.min(1, 1.5 - Math.hypot(i + 0.5 - x, j + 0.5 - y));
      if (q > v + 0.05) {
        v = q;
        at = k / (STROKE.length - 1);
      }
    });
    if (v > 0.25) INK.push([i, j, at, v > 0.7 ? 1 : 0.5]);
  }
const DIG: Record<string, string> = {
  1: 'M-2.5 -4L0.8 -7V7',
  2: 'M-4 -3.5Q-3.6 -7 0 -7Q4 -7 4 -3.4Q4 -1 1 1.6L-4.2 7H4.4',
  7: 'M-4.2 -7H4.2L-1 7',
};
/** 書いた割合がここまでのときの、平均・重み・近傍の答え */
const ANS: [number, string][] = [
  [0.3, '   '],
  [0.55, '171'],
  [0.85, '777'],
  [2, '227'],
];
/** 先を原点に、右へ伸びるペン */
const PEN = P('fs', 'M0 0L8 -4.3H31V4.3H8Z') + P('fb', 'M14 -4.3H31V4.3H14Z', ' opacity=".45"') + P('c', 'M8 -4.3V4.3');
/** 先が高さ y にあるときのペンの傾き [°]。上のほうを書くときは寝かせて、図の中に収める */
const lean = (y: number): number =>
  Math.min(53, ((Math.asin(Math.min(1, Math.max(0, (y - 3.8) / 31.3))) - 0.138) * 180) / Math.PI);

/* 手書き文字認識: マス目にペンで 2 を書く。右の 3 つは平均・重み・近傍の答えで、書くにつれて変わる。
   止まっている絵は書き終わる直前で、1 つだけ 7 と答えている */
export function art(t: number): string {
  const u = mod(t + 2.35, loop),
    p = Math.min(1, u / 2.4),
    fade = u > 3.6 ? Math.max(0, r1((4 - u) / 0.4)) : 1;
  let hi = '',
    lo = '';
  for (const [i, j, at, v] of INK) {
    if (at > p) continue;
    const d = `M${X0 + i * C} ${Y0 + j * C}h${C}v${C}h-${C}Z`;
    if (v === 1) hi += d;
    else lo += d;
  }
  const k = p * (STROKE.length - 1),
    i = Math.min(STROKE.length - 2, Math.floor(k)),
    f = k - i,
    up = u > 2.4 ? Math.min(1, (u - 2.4) / 0.3) * (u > 3.7 ? (4 - u) / 0.3 : 1) : 0,
    back = u > 2.9 ? Math.min(1, (u - 2.9) / 0.9) : 0,
    ax = STROKE[i][0] + (STROKE[i + 1][0] - STROKE[i][0]) * f,
    ay = STROKE[i][1] + (STROKE[i + 1][1] - STROKE[i][1]) * f,
    x = X0 + C * (ax + (STROKE[0][0] - ax) * back),
    y = Y0 + C * (ay + (STROKE[0][1] - ay) * back) - 2 * up;
  const W = NC * C;
  let s = P('hd', `M${X0} ${Y0}h${W}v${W}h-${W}Z`);
  let ink = P('fa', lo, ' opacity=".45"') + P('fa', hi);
  const ans = (ANS.find(([q]) => p <= q) as [number, string])[1];
  for (let n = 0; n < 3; n++) {
    const cx = 75 + n * 17,
      c = ans[n],
      odd = c !== ans[0];
    /* 消えていく間は、灰の四角の上で色を薄める */
    if (c === ' ' || fade < 1) s += P('c g', `M${cx - 6.5} 12h13v24h-13Z`);
    if (c !== ' ')
      ink += `${P(odd ? 'kr' : 'a', `M${cx - 6.5} 12h13v24h-13Z`)}<g transform="translate(${cx} 24)">${P(odd ? 'kr' : 'a', DIG[c])}</g>`;
  }
  s += fade < 1 ? `<g opacity="${fade}">${ink}</g>` : ink;
  let grid = '';
  for (let n = 2; n < NC; n += 2) grid += `M${X0 + n * C} ${Y0}v${W}M${X0} ${Y0 + n * C}h${W}`;
  s += P('c t', grid, ' opacity=".25"') + P('c', `M${X0} ${Y0}h${W}v${W}h-${W}Z`);
  return `${s}<g transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(-lean(y))})">${PEN}</g>`;
}
