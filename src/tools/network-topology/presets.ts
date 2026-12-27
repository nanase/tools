/** 用意したグラフ。ノードの数はページの比較に使う 11 種が 20 で、ピーターセンなどの 3 種は形で決まる */
import { mulberry32 } from '@lib/num/rng';
import { Net, type Pair, type XY } from './net';

const TAU = 2 * Math.PI;
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
/** 上から右回りに並べた n 個の点 */
const ring = (n: number, r = 1): XY[] =>
  range(n).map((i) => [r * Math.sin((i / n) * TAU), -r * Math.cos((i / n) * TAU)]);

type Spec = [n: number, pos: XY[], pairs: Pair[]];

/** ばねと反発で点を配置する（Fruchterman–Reingold）。形の決まっていないグラフに使う */
function force(n: number, pairs: readonly Pair[], seed: number, steps = 420): XY[] {
  const r = mulberry32(seed),
    k = 1.55 / Math.sqrt(n),
    p = ring(n, 0.8).map(([x, y]): XY => [x + r() * 0.3, y + r() * 0.3]);
  for (let s = 0; s < steps; s++) {
    const f = p.map((): XY => [0, 0]),
      lim = 0.12 * (1 - s / steps) + 0.002;
    const push = (i: number, j: number, gain: (d: number) => number): void => {
      const dx = p[i][0] - p[j][0],
        dy = p[i][1] - p[j][1],
        q = gain(Math.hypot(dx, dy) || 1e-3);
      f[i][0] += dx * q;
      f[i][1] += dy * q;
      f[j][0] -= dx * q;
      f[j][1] -= dy * q;
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) push(i, j, (d) => (k * k) / d / d);
    for (const [a, b] of pairs) push(a, b, (d) => -d / k);
    p.forEach((c, i) => {
      const len = Math.hypot(...f[i]) || 1,
        m = Math.min(len, lim);
      c[0] += (f[i][0] / len) * m - c[0] * 0.004;
      c[1] += (f[i][1] / len) * m - c[1] * 0.004;
    });
  }
  const X = p.map((c) => c[0]),
    Y = p.map((c) => c[1]),
    cx = (Math.min(...X) + Math.max(...X)) / 2,
    cy = (Math.min(...Y) + Math.max(...Y)) / 2,
    m = Math.max(Math.max(...X) - cx, Math.max(...Y) - cy);
  return p.map((c) => [(c[0] - cx) / m, (c[1] - cy) / m]);
}

/** 一般化ピーターセングラフ GP(n, k)。内側の輪の半径は r */
const gp = (n: number, k: number, r: number): Spec => [
  2 * n,
  [...ring(n), ...ring(n, r)],
  range(n).flatMap((i): Pair[] => [
    [i, (i + 1) % n],
    [i, i + n],
    [n + i, n + ((i + k) % n)],
  ]),
];

/** どのノードも次数 d の、つながったグラフを乱数で作る。重なりが出たら作り直す */
function regular(n: number, d: number, seed: number): Pair[] {
  const r = mulberry32(seed);
  for (;;) {
    const s = range(n * d).map((i) => i % n);
    for (let i = s.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [s[i], s[j]] = [s[j], s[i]];
    }
    const pairs = range(s.length / 2).map((i): Pair => [s[2 * i], s[2 * i + 1]]),
      g = new Net(n, [], pairs);
    if (g.edges.length === (n * d) / 2 && g.connected) return pairs;
  }
}

function tree(): Spec {
  const pos = range(20).map((i): XY => {
    const depth = Math.floor(Math.log2(i + 1)),
      w = 2 ** depth;
    return [((i - w + 1.5) / w) * 2 - 1, (depth / 4) * 1.7 - 0.85];
  });
  return [20, pos, range(19).map((i): Pair => [i + 1, i >> 1])];
}

const grid = (): Spec => [
  20,
  range(20).map((i): XY => [(i % 5) / 2 - 1, Math.floor(i / 5) / 2 - 0.75]),
  range(20).flatMap((i) => [...(i % 5 < 4 ? [[i, i + 1] as Pair] : []), ...(i < 15 ? [[i, i + 5] as Pair] : [])]),
];

/** Barabási–Albert。三角形から始め、次数に比例する確率で選んだ 2 個へつなぐ */
function scaleFree(): Spec {
  const r = mulberry32(11),
    pairs: Pair[] = [
      [0, 1],
      [1, 2],
      [0, 2],
    ],
    pool = pairs.flat();
  for (let v = 3; v < 20; v++) {
    const to = new Set<number>();
    while (to.size < 2) to.add(pool[Math.floor(r() * pool.length)]);
    for (const u of to) {
      pairs.push([v, u]);
      pool.push(v, u);
    }
  }
  return [20, force(20, pairs, 3), pairs];
}

/** Watts–Strogatz。両どなり 2 個ずつとつないだ輪から、各エッジの片方の端を確率 0.3 でつなぎ替える。つながっている組は選ばない */
function smallWorld(): Spec {
  const r = mulberry32(8),
    g = new Net(
      20,
      [],
      [1, 2].flatMap((step) => range(20).map((i): Pair => [i, (i + step) % 20])),
    );
  for (const step of [1, 2])
    for (const i of range(20)) {
      const e = g.find(i, (i + step) % 20);
      if (!e || r() >= 0.3) continue;
      let j: number;
      do j = Math.floor(r() * 20);
      while (j === i || g.find(i, j));
      g.remove(e);
      g.add(i, j);
    }
  return [20, ring(20), g.pairs()];
}

function randomRegular(): Spec {
  const pairs = regular(20, 4, 3);
  return [20, force(20, pairs, 5), pairs];
}

/** Robertson の作り方: 五角形 P0〜P4 と五芒星 Q0〜Q4。Ph の j は、どの Qi でも (h·i + j) mod 5 とつながる */
function hoffmanSingleton(): Spec {
  const pos: XY[] = [],
    pairs: Pair[] = [];
  for (let g = 0; g < 10; g++) {
    const a = (g / 10) * TAU;
    for (let j = 0; j < 5; j++) {
      const t = a + (j / 5) * TAU;
      pos.push([0.8 * Math.sin(a) + 0.185 * Math.sin(t), -0.8 * Math.cos(a) - 0.185 * Math.cos(t)]);
    }
  }
  const P = (h: number, j: number): number => h * 10 + (j % 5),
    Q = (i: number, j: number): number => i * 10 + 5 + (j % 5);
  for (let h = 0; h < 5; h++)
    for (let j = 0; j < 5; j++) {
      pairs.push([P(h, j), P(h, j + 1)], [Q(h, j), Q(h, j + 2)]);
      for (let i = 0; i < 5; i++) pairs.push([P(h, j), Q(i, h * i + j)]);
    }
  return [50, pos, pairs];
}

const SPECS = {
  star: ['スター', () => [20, [[0, 0], ...ring(19)], range(19).map((i): Pair => [0, i + 1])]],
  tree: ['二分木', tree],
  cycle: ['リング', () => [20, ring(20), range(20).map((i): Pair => [i, (i + 1) % 20])]],
  prism: ['十角柱', () => gp(10, 1, 0.6)],
  grid: ['格子', grid],
  dodeca: ['正十二面体', () => gp(10, 2, 0.58)],
  desargues: ['デザルグ', () => gp(10, 3, 0.6)],
  sf: ['スケールフリー', scaleFree],
  sw: ['スモールワールド', smallWorld],
  rand4: ['ランダム正則', randomRegular],
  complete: ['完全グラフ', () => [20, ring(20), range(20).flatMap((i) => range(i).map((j): Pair => [j, i]))]],
  petersen: ['ピーターセン', () => gp(5, 2, 0.5)],
  heawood: [
    'ヒーウッド',
    () => [
      14,
      ring(14),
      range(14).flatMap((i): Pair[] => [[i, (i + 1) % 14], ...(i % 2 ? [] : [[i, (i + 5) % 14] as Pair])]),
    ],
  ],
  hs: ['ホフマン–シングルトン', hoffmanSingleton],
} satisfies Record<string, [name: string, make: () => Spec]>;

export type PresetId = keyof typeof SPECS;
export const PRESETS = Object.keys(SPECS) as PresetId[];
export const isPreset = (v: unknown): v is PresetId => typeof v === 'string' && Object.hasOwn(SPECS, v);
export const nameOf = (id: PresetId): string => SPECS[id][0];

const made = new Map<PresetId, Net>();
/** 用意したグラフの複製 */
export function preset(id: PresetId): Net {
  const g = made.get(id) ?? new Net(...(SPECS[id][1]() as Spec));
  made.set(id, g);
  return g.clone();
}

/** エッジ数と消失率を比べる、ノードが 20 個のグラフ */
export const SAME20 = PRESETS.slice(0, 11);
