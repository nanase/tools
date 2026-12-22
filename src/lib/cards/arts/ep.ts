import { cut, ease, mod, P, r1 } from '../draw';

export const loop = 5;

/** 字句の線。中心が原点で、数は幅 5・高さ 8 */
const NUM: Record<number, string> = {
    0: 'M-2.6 -4H2.6V0H-2.6V4H2.6',
    2: 'M-2.6 -4H2.6V4H-2.6M-1.6 0H2.6',
    4: 'M-2.4 -4V0.8H3M1.4 -2V4',
  },
  PLUS = [
    [-2.8, 0, 2.8, 0],
    [0, -2.8, 0, 2.8],
  ],
  TIMES = [
    [-2.2, -2.2, 2.2, 2.2],
    [2.2, -2.2, -2.2, 2.2],
  ];
/** 木での位置。左から読むと式の順になる */
const TREE: [number, number][] = [
  [11, 26],
  [35, 10.6],
  [59, 38],
  [83, 24],
  [109, 38],
];

/* 式の構文解析: 2 + 3 × 4 の字句が横 1 列から木になる。× が 3 と 4 を結び、+ が 2 と × を結ぶ。
   数は四角、演算子は黄の丸。止まっている絵は組み終えた木 */
export function art(t: number): string {
  const u = mod(t, loop),
    back = 1 - ease((u - 1.3) / 0.7),
    m = Math.max(back, ease((u - 2.7) / 0.7)),
    q = Math.max(back, ease((u - 3.6) / 0.7)),
    /* 字句ごとの上がり下がり。+ と 2 は後から動く */
    y = TREE.map(([, ty], i) => 24 + (ty - 24) * (i > 1 ? m : q) + (i === 3 ? -7 * m * (1 - q) : 0)),
    edge = (a: number, b: number, o: number): string =>
      o > 0.02 ? P('c', `M${TREE[a][0]} ${r1(y[a])}L${TREE[b][0]} ${r1(y[b])}`, ` opacity="${r1(o)}"`) : '';
  let s = edge(3, 2, m) + edge(3, 4, m) + edge(1, 0, q) + edge(1, 3, q);
  TREE.forEach(([x], i) => {
    const op = i % 2 === 1,
      g = `<g transform="translate(${x} ${r1(y[i])})">`;
    s += op
      ? `${g}<circle class="fa" r="7.2"/>${cut(i === 1 ? PLUS : TIMES)}</g>`
      : `${g}<rect class="fs" x="-6.6" y="-6.6" width="13.2" height="13.2" rx="2.4"/>${P('c', NUM[i])}</g>`;
  });
  return s;
}
