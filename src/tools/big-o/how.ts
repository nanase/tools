/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .bo-how にある:
 * bo-h-ax 軸、bo-h-a 主な項・元の式の線と塗り（橙）、bo-h-b 比べる側（青緑）、bo-h-x 消す線、bo-h-gd 目安の線、
 * bo-h-tx 文字、bo-h-m 数式の文字。押すと動く部品には bo-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

const f = (v: number): string => String(Math.round(v * 10) / 10);
const path = (c: string, d: string): string => `<path class="${c}" d="${d}"/>`;
const rect = (c: string, x: number, y: number, w: number, h: number, more = ''): string =>
  `<rect class="${c}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"${more}/>`;
const text = (x: number, y: number, s: string, c = 'bo-h-tx', anchor = 'middle'): string =>
  `<text class="${c}" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const math = (x: number, y: number, s: string, c = '', anchor = 'middle'): string =>
  text(x, y, s, `bo-h-m${c}`, anchor);
/** 右上の指数・右下の添字。続く文字は高さが戻らないので close で戻す */
const up = (s: string): string => `<tspan dy="-0.5em" font-size="70%">${s}</tspan>`;
const close = (s: string): string => `<tspan dy="0.35em">${s}</tspan>`;
const down = (s: string): string => `<tspan dy="0.3em" font-size="70%">${s}</tspan>`;
const N2 = `𝑛${up('2')}`;
const curve = (y: (x: number) => number, x0: number, x1: number): string =>
  Array.from({ length: 41 }, (_, i) => {
    const x = x0 + ((x1 - x0) * i) / 40;
    return `${i ? 'L' : 'M'}${f(x)} ${f(y(x))}`;
  }).join('');

/* 1: 二重の繰り返し。n × n のマスを順に埋める */
function counting(): string {
  const n = 5,
    s = 12,
    x0 = 34,
    y0 = 20;
  let h = '';
  for (let i = 0; i < n * n; i++) {
    const k = ` style="--how-e:linear(0,0 ${f(i * 2.4)}%,1 ${f(i * 2.4 + 4)}%,1)"`;
    h += rect('bo-h-a bo-k-cell', x0 + (i % n) * s, y0 + Math.floor(i / n) * s, s - 2, s - 2, `${k} rx="1.5"`);
  }
  return (
    h +
    math(x0 + (n * s) / 2 - 1, 14, '𝑛') +
    math(x0 - 10, y0 + (n * s) / 2 + 3, '𝑛') +
    math(122, 48, N2, ' bo-h-l') +
    text(120, 64, 'ステップ')
  );
}

/* 2: 3n² + 5n の内訳。n が増えると 5n の割合が減る */
function minor(): string {
  let h = '';
  [10, 100, 1000].forEach((n, i) => {
    const y = 23 + i * 19,
      w = 108,
      b = (5 / (3 * n + 5)) * w;
    h +=
      rect('bo-h-a', 44, y, w - b, 12) +
      rect('bo-h-b bo-k-shrink', 44 + w - b, y, b, 12, ` style="--bo-r:${f((w * 5) / 35 / b)}"`) +
      math(38, y + 10, n.toLocaleString('en-US'), ' bo-h-n', 'end');
  });
  return `${math(72, 15, `3${N2}`, ' bo-h-ta')}${math(140, 15, '5𝑛', ' bo-h-tb')}${math(38, 15, '𝑛', '', 'end')}${h}`;
}

const strike = (c: string, d: string): string => `<path class="bo-h-x ${c}" pathLength="1" d="${d}"/>`;
/* 3: 3n² から定数倍を消し、O(n²) を残す */
const dropping = (): string =>
  math(68, 34, '3', ' bo-h-l bo-h-off') +
  math(88, 34, N2, ' bo-h-l bo-h-ta') +
  strike('bo-k-s1', 'M60 36L76 20') +
  `<g class="bo-k-out">${path('bo-h-ar', 'M80 43V54M75.5 49.5L80 54L84.5 49.5')}${math(80, 77, `O(${N2}${close(')')}`, ' bo-h-l')}</g>`;

/* 4: n₀ より先では、c 倍した式が元の式より上にある */
function bound(): string {
  const g = (x: number): number => 72 - 0.0042 * (x - 20) ** 2 - 4,
    q = (x: number): number => 72 - 14 - 0.0021 * (x - 20) ** 2 - 2.5 * Math.sin((x - 20) / 7),
    X0 = 85;
  return (
    path('bo-h-ax', 'M20 6V72H150') +
    path('bo-h-gd', `M${X0} 12V72`) +
    `<path class="bo-h-la bo-k-draw" pathLength="1" d="${curve(q, 20, 144)}"/>` +
    `<path class="bo-h-lb bo-k-late" pathLength="1" d="${curve(g, 20, 144)}"/>` +
    math(X0, 82.5, `𝑛${down('0')}`) +
    math(109, 15, '𝑐 𝑔(𝑛)', ' bo-h-tb') +
    math(136, 58, '𝑓(𝑛)', ' bo-h-ta')
  );
}

/* 5: n を 2 倍にしたときのステップの数 */
function doubling(): string {
  let h =
    path('bo-h-ax', 'M10 70H150') +
    rect('bo-h-b', 12, 8, 7, 7) +
    text(22, 15, '元の n', 'bo-h-tx', 'start') +
    rect('bo-h-a', 12, 21, 7, 7) +
    text(22, 28, '2 倍の n', 'bo-h-tx', 'start');
  const rows: [string, number][] = [
    ['log 𝑛', 1.18],
    ['𝑛', 2],
    [N2, 4],
  ];
  rows.forEach(([s, k], i) => {
    const x = 18 + i * 47,
      b = 13;
    h +=
      rect('bo-h-b', x, 70 - b, 14, b) +
      rect('bo-h-a bo-k-grow', x + 17, 70 - b * k, 14, b * k, ` style="--bo-r:${f(1 / k)}"`) +
      math(x + 15, 82, s) +
      text(x + 24, 70 - b * k - 4, i ? `${k} 倍` : '少し増加');
  });
  return h;
}

const fig = (label: string, body: string): string =>
  `<svg viewBox="0 0 160 86" role="img" aria-label="${label}">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: 'ステップを数える',
    fig: fig('n 行 n 列のマスを 1 つずつ埋める図', counting()),
    p: 'n 回の処理を n 回繰り返すと、ステップの数は n × n になります。',
    anim: 4,
  },
  {
    h: '小さい項を除く',
    fig: fig('n が 10・100・1,000 と増えると、3n² + 5n に占める 5n の割合が減る図', minor()),
    p: 'n が大きくなると最も速く増える項がほとんどを占めるので、ほかの項は除きます。',
    anim: 3.5,
  },
  {
    h: '定数倍を除く',
    fig: fig('3n² から 3 を消し、O(n²) が残る図', dropping()),
    p: 'コンピュータの速さやプログラムの書き方で変わる定数倍も除き、増え方だけを残します。',
    anim: 4,
  },
  {
    h: '上限を表す',
    fig: fig('n₀ より右で、c 倍した g(n) の線が f(n) の線より上にある図', bound()),
    p: 'n がある値以上なら、ステップの数は式を定数倍した値を超えません。',
    anim: 4.5,
  },
  {
    h: '増え方を比べる',
    fig: fig('n を 2 倍にすると、log n は少し増え、n は 2 倍、n の 2 乗は 4 倍になる図', doubling()),
    p: 'n を 2 倍にしたときのステップの数を比べると、式の違いがはっきりします。',
    anim: 3.5,
  },
];
