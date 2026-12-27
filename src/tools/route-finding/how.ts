/** 「しくみ」の図。01〜06 の数は、小さな道路網を search.ts で探した結果から出す */
import type { HowStep } from '@lib/ui/how';
import { connect, type Network } from './network';
import { type Method, search } from './search';

const W = 210,
  H = 130;
/** 交差点の位置と名前 */
const P = [
  ['S', 22, 68],
  ['A', 70, 26],
  ['B', 72, 108],
  ['C', 130, 26],
  ['D', 131, 106],
  ['T', 188, 66],
] as const;
/** 道の両端・長さ・長さを書く位置 */
const ROADS = [
  [0, 1, 7, 38, 41],
  [0, 2, 8, 39, 97],
  [1, 2, 9, 80, 66],
  [1, 3, 6, 100, 18],
  [2, 4, 6, 102, 101],
  [3, 4, 9, 122, 66],
  [3, 5, 9, 168, 40],
  [4, 5, 7, 168, 94],
] as const;
const S = 0,
  T = 5;
/** 長さは、直線距離の 10 分の 1 を下回らないように決めてある */
export const SMALL: Network = connect({
  W,
  H,
  xs: Float64Array.from(P, (p) => p[1] / 10),
  ys: Float64Array.from(P, (p) => p[2] / 10),
  roads: ROADS.map(([a, b, len]) => ({ a, b, cls: 0, one: false, mid: [], len, kmh: 30 })),
});
const run = (how: Method) => search(SMALL, how, { start: S, goal: T, metric: 'dist' });
export const FOUND = run('dijkstra');
/** 確定した順の番号と、出発点からの長さ */
const rank = P.map((_, v) => FOUND.order.indexOf(v)),
  reach = P.map((_, v) => FOUND.reach[rank[v]]);

const f = (v: number): string => String(Math.round(v * 10) / 10);
/** 動く部品の進む間。1 周のうち a % から b % まで */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${a}%,1 ${b}%,1)`;
const show = (body: string, a: number, b = a + 10): string => `<g class="rtf-k-show" style="${span(a, b)}">${body}</g>`;
const draw = (d: string, cls: string, a: number, b: number): string =>
  `<path d="${d}" pathLength="1" class="${cls} rtf-k-draw" style="${span(a, b)}"/>`;
const svg = (b: string): string => `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true" class="rtf-h">${b}</svg>`;
const txt = (x: number, y: number, t: string | number, cls = ''): string =>
  `<text x="${f(x)}" y="${f(y)}" text-anchor="middle" class="${cls}">${t}</text>`;
const link = (a: number, b: number): string => `M${P[a][1]} ${P[a][2]}L${P[b][1]} ${P[b][2]}`;

const road = (i: number, cls = 'rtf-h-l'): string => `<path d="${link(ROADS[i][0], ROADS[i][1])}" class="${cls}"/>`;
const roads = (): string => ROADS.map((_, i) => road(i)).join('');
const lengths = (): string => ROADS.map(([, , len, x, y]) => txt(x, y, len, 'rtf-h-n')).join('');
/** 交差点。done は確定、next は候補 */
const node = (v: number, kind: '' | 'done' | 'next' | 'goal', label: string | number = ''): string => {
  const [, x, y] = P[v];
  return `<circle cx="${x}" cy="${y}" r="10.5" class="rtf-h-v ${kind && `rtf-h-${kind}`}"/>${txt(x, y + 4, label, kind === 'done' || kind === 'goal' ? 'rtf-h-w' : 'rtf-h-b')}`;
};
const ends = (): string => txt(P[S][1], P[S][2] - 15, '出発点') + txt(P[T][1], P[T][2] - 15, '目的地');

const graph = (): string => svg(roads() + lengths() + ends() + P.map((_, v) => show(node(v, ''), 6 + v * 6)).join(''));

/** 近い順に 3 つを確定したところ */
const settle = (): string => {
  const now = 3,
    seen = new Set<number>(
      ROADS.flatMap(([a, b]) => (rank[a] < now && rank[b] >= now ? [b] : rank[b] < now && rank[a] >= now ? [a] : [])),
    );
  return svg(
    roads() +
      ends() +
      P.map((_, v) => {
        if (rank[v] < now) return node(v, '') + show(node(v, 'done', reach[v]), 8 + rank[v] * 18);
        return seen.has(v) ? show(node(v, 'next'), 48) : node(v, '');
      }).join(''),
  );
};

/** 目的地の候補の長さが、C を通る道から D を通る道に替わる */
const relax = (): string => {
  const viaC = reach[3] + ROADS[6][2],
    [, x, y] = P[T];
  return svg(
    roads() +
      road(6, 'rtf-h-m') +
      draw(link(4, 5), 'rtf-h-g', 12, 36) +
      txt(168, 40, ROADS[6][2], 'rtf-h-n') +
      txt(168, 94, ROADS[7][2], 'rtf-h-n') +
      [0, 1, 2, 3, 4].map((v) => node(v, 'done', reach[v])).join('') +
      `<circle cx="${x}" cy="${y}" r="10.5" class="rtf-h-v rtf-h-next"/>` +
      show(txt(x, y + 4, reach[T], 'rtf-h-b'), 40) +
      txt(x - 24, y + 4, viaC, 'rtf-h-old') +
      draw(`M${x - 33} ${y}H${x - 15}`, 'rtf-h-x', 40, 50),
  );
};

/** 確定した交差点より近い道は、ほかの候補を回っても作れない */
const why = (): string =>
  svg(
    `<circle cx="60" cy="68" r="46" class="rtf-h-a"/>` +
      `<path d="M60 68L104 46" class="rtf-h-g"/><path d="M60 68L76 110" class="rtf-h-m"/>` +
      draw('M76 110C112 122 134 92 111 53', 'rtf-h-m', 14, 55) +
      `<circle cx="60" cy="68" r="7" class="rtf-h-v rtf-h-done"/>` +
      `<circle cx="104" cy="46" r="8" class="rtf-h-v rtf-h-done"/><circle cx="76" cy="111" r="7" class="rtf-h-v rtf-h-next"/>` +
      txt(48, 88, '出発点') +
      `<text x="118" y="42">次に確定</text>` +
      `<text x="90" y="126">ほかの候補</text>` +
      show('<text x="136" y="90">必ず遠回り</text>', 50),
  );

/** 目的地から 1 つ手前の交差点をたどる */
const trace = (): string => {
  const back = [...FOUND.nodes].reverse();
  return svg(
    roads() +
      back
        .slice(1)
        .map((v, i) => draw(link(back[i], v), 'rtf-h-g', 8 + i * 18, 26 + i * 18))
        .join('') +
      ends() +
      P.map((_, v) => node(v, v === T ? 'goal' : back.includes(v) ? 'done' : '', reach[v])).join(''),
  );
};

/** 出発点からの長さ g と、目的地までの直線 h を足す */
const add = (): string => {
  const [, x, y] = P[3];
  return svg(
    roads() +
      `<path d="${link(0, 1)}" class="rtf-h-g"/><path d="${link(1, 3)}" class="rtf-h-g"/>` +
      draw(link(3, 5), 'rtf-h-e', 12, 45) +
      node(0, 'done') +
      node(1, 'done') +
      node(2, '') +
      node(4, '') +
      `<circle cx="${x}" cy="${y}" r="10.5" class="rtf-h-v rtf-h-next"/>` +
      node(5, 'goal') +
      txt(100, 19, '道のり', 'rtf-h-gt') +
      show(txt(178, 32, '直線距離', 'rtf-h-et'), 40) +
      show(txt(104, 72, '道のり＋直線距離', 'rtf-h-sum'), 50),
  );
};

/** 直線は、曲がった道より長くならない */
const bound = (): string =>
  svg(
    '<path d="M28 96C40 40 82 108 104 62S160 92 182 34" class="rtf-h-m"/>' +
      draw('M28 96L182 34', 'rtf-h-e', 10, 50) +
      '<circle cx="28" cy="96" r="7" class="rtf-h-v rtf-h-done"/><circle cx="182" cy="34" r="7" class="rtf-h-v rtf-h-goal"/>' +
      txt(58, 48, '実際の道') +
      txt(142, 104, '直線距離', 'rtf-h-et') +
      '<path d="M139 92L128 62" class="rtf-h-l"/>',
  );

/** 半径 r の円 1 つと、半径 r/2 の円 2 つ */
const both = (): string => {
  const ring = (x: number, y: number, r: number, cls: string, a: number): string =>
    `<circle cx="${x}" cy="${y}" r="${r}" class="rtf-h-a ${cls} rtf-k-grow" style="transform-origin:${x}px ${y}px;${span(a, a + 45)}"/>`;
  const dot = (x: number, y: number, kind: string): string =>
    `<circle cx="${x}" cy="${y}" r="5" class="rtf-h-v ${kind}"/>`;
  return svg(
    ring(56, 72, 44, '', 5) +
      dot(56, 72, 'rtf-h-done') +
      dot(100, 72, 'rtf-h-goal') +
      ring(140, 72, 22, '', 5) +
      ring(184, 72, 22, 'rtf-h-a2', 5) +
      dot(140, 72, 'rtf-h-done') +
      dot(184, 72, 'rtf-h-goal') +
      txt(56, 18, '出発点だけ') +
      txt(162, 18, '両側から'),
  );
};

export const HOW: readonly HowStep[] = [
  {
    h: 'グラフにする',
    fig: graph(),
    anim: 3.5,
    p: '交差点を頂点、道を辺として、辺に道の長さを付けます。',
  },
  {
    h: '近い順に確定する',
    fig: settle(),
    anim: 4,
    p: '候補のうち出発点から最も近い交差点を確定し、その隣を候補に加えます。',
  },
  {
    h: '候補の長さを更新する',
    fig: relax(),
    anim: 4,
    p: '確定した交差点を通ると近くなる候補は、長さを短いほうに書き換えます。',
  },
  {
    h: '確定した長さは変わらない',
    fig: why(),
    anim: 4,
    p: 'ほかの候補を回る経路は必ず遠くなるので、後から短くなることはありません。',
  },
  {
    h: '経路をさかのぼる',
    fig: trace(),
    anim: 4,
    p: '目的地から 1 つ手前の交差点を順にたどると、最短経路になります。',
  },
  {
    h: '見積もりを足す',
    fig: add(),
    anim: 4,
    p: 'A* 探索は道のりに目的地までの直線距離を足した値の小さい順に確定します。',
  },
  {
    h: '見積もりの条件',
    fig: bound(),
    anim: 3.5,
    p: '直線距離は実際の道より長くならないので、最短経路を見落としません。',
  },
  {
    h: '両側から探す',
    fig: both(),
    anim: 3.5,
    p: '双方向探索の範囲は、半径が半分の円 2 つ分ほどに小さくなります。',
  },
];
