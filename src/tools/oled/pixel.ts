/** 画素と副画素の並び・形・色と、副画素ごとの電流の分け方 */

/** スマートフォンかテレビ */
export type Kind = 'phone' | 'tv';
/** 副画素 */
export type Lamp = 'r' | 'g' | 'b' | 'w';
export type P2 = [number, number];
/** 線形の赤・緑・青 */
export type RGB = [number, number, number];

/** 画面の画素の数 */
export const GRID: Record<Kind, P2> = { phone: [2400, 1200], tv: [3840, 1920] };
/** 1 画素の幅 [mm]。スマートフォンは 460 ppi、テレビは 65 型ほど */
export const PITCH: Record<Kind, number> = { phone: 0.0552, tv: 0.375 };
/** 副画素の半分の大きさ。1 画素の幅を 1 とする。赤と青はひし形、緑は長円、bar はテレビの縦長の四角 */
export const SIZE = { r: 0.34, b: 0.42, g: [0.23, 0.15], bar: [0.092, 0.4] } as const;
/** 図に描く光の色 */
export const LIGHT: Record<Lamp, RGB> = {
  r: [1, 0.05, 0.02],
  g: [0.06, 0.95, 0.14],
  b: [0.07, 0.2, 1],
  w: [0.92, 0.95, 1],
};
/** テレビの副画素の、左からの順 */
const TV = ['r', 'w', 'b', 'g'] as const;

const bar = (x: number, y: number): P2[] => {
  const [a, b] = SIZE.bar;
  return [
    [x - a, y - b],
    [x + a, y - b],
    [x + a, y + b],
    [x - a, y + b],
  ];
};
/** 角を落としたひし形 */
const diamond = (x: number, y: number, r: number): P2[] => {
  const k = r * 0.14;
  const [far, near] = [r - k * 0.4, r - k * 1.3];
  return [
    [x, y - far],
    [x + k, y - near],
    [x + near, y - k],
    [x + far, y],
    [x + near, y + k],
    [x + k, y + near],
    [x, y + far],
    [x - k, y + near],
    [x - near, y + k],
    [x - far, y],
    [x - near, y - k],
    [x - k, y - near],
  ];
};
/** 45° に傾けた長円。s は傾ける向き */
const oval = (x: number, y: number, s: number): P2[] =>
  Array.from({ length: 28 }, (_, i): P2 => {
    const t = (i / 28) * 2 * Math.PI;
    const [u, v] = [SIZE.g[0] * Math.cos(t), SIZE.g[1] * Math.sin(t)];
    const c = Math.SQRT1_2;
    return [x + c * u - s * c * v, y + s * c * u + c * v];
  });

/** 選んだ画素の副画素。at は図の中心からの位置で、単位は 1 画素の幅（x は右、y は下） */
export interface Sub {
  k: Lamp;
  at: P2;
  poly: P2[];
}
export const SUBS: Record<Kind, readonly Sub[]> = {
  phone: [
    { k: 'g', at: [0, -0.21], poly: oval(0, -0.21, 1) },
    { k: 'r', at: [-0.5, 0.29], poly: diamond(-0.5, 0.29, SIZE.r) },
    { k: 'b', at: [0.5, 0.29], poly: diamond(0.5, 0.29, SIZE.b) },
  ],
  tv: TV.map((k, i) => ({ k, at: [-0.375 + 0.25 * i, 0], poly: bar(-0.375 + 0.25 * i, 0) })),
};
export const subOf = (kind: Kind, k: Lamp): Sub => SUBS[kind].find((s) => s.k === k) ?? SUBS[kind][0];

/** 画像の 1 点（0〜1）の、線形の色を返す関数 */
export type Sample = (u: number, v: number) => readonly [number, number, number];

/** 色 c を出すときの、副画素 k に流す電流の割合。テレビは 3 色に共通する分を白の副画素に回す */
export function split(c: readonly [number, number, number], k: Lamp, kind: Kind): number {
  const w = kind === 'tv' ? Math.min(...c) : 0;
  return k === 'w' ? w : c[k === 'r' ? 0 : k === 'g' ? 1 : 2] - w;
}
/** これより小さい電流は 0 とみなす */
export const FAINT = 0.004;
/** 画面の位置 pick にある副画素 k の電流（いちばん明るいときを 1 とする）。level は画面の明るさ */
export function current(kind: Kind, k: Lamp, pick: P2, at: Sample, level: number): number {
  const [gx, gy] = GRID[kind];
  /* スマートフォンの副画素は 1 つずつ違う位置の色、テレビの 4 つは同じ画素の色を出す */
  const [x, y] = kind === 'phone' ? subOf(kind, k).at : [0, 0];
  const a = split(at((pick[0] * gx + x) / gx, (pick[1] * gy + y) / gy), k, kind) * level;
  return a < FAINT ? 0 : a;
}

/** 選んだ画素のまわりにある副画素。v は電流の割合 */
export interface Lit extends Sub {
  v: number;
}
/** pick のまわり R 画素ぶんの副画素。位置は選んだ画素の図の中心から数える */
export function lattice(kind: Kind, pick: P2, at: Sample, R: number): Lit[] {
  const [gx, gy] = GRID[kind];
  const [ox, oy] = [pick[0] * gx, pick[1] * gy];
  const out: Lit[] = [];
  const put = (k: Lamp, x: number, y: number, poly: P2[], sx = x): void => {
    if (x < 0 || y < 0 || x > gx || y > gy) return;
    out.push({ k, at: [x - ox, y - oy], poly, v: split(at(sx / gx, y / gy), k, kind) });
  };
  const [i0, j0] = [Math.round(ox), Math.round(oy - 0.21)];
  for (let j = Math.floor(oy) - R; j <= Math.floor(oy) + R; j++)
    for (let i = Math.floor(ox) - R; i <= Math.floor(ox) + R; i++) {
      const [x, y] = [i + 0.5, j + 0.5];
      if (kind === 'tv') {
        TV.forEach((k, n) => {
          const X = i + 0.125 + 0.25 * n;
          put(k, X, y, bar(X - ox, y - oy), x);
        });
        continue;
      }
      const k = (i + j) % 2 === 0 ? 'r' : 'b';
      put(k, x, y, diamond(x - ox, y - oy, SIZE[k]));
      put('g', i, j, oval(i - ox, j - oy, (i + j - i0 - j0) % 2 === 0 ? 1 : -1));
    }
  return out;
}
/** 選んだ画素の副画素のうち、いちばん明るいもの。差が小さいときは先に並ぶものを選ぶ */
export function brightest(kind: Kind, lamps: readonly Lit[]): Lamp {
  const v = (s: Sub): number =>
    lamps.find((q) => q.k === s.k && Math.abs(q.at[0] - s.at[0]) < 0.01 && Math.abs(q.at[1] - s.at[1]) < 0.01)?.v ?? 0;
  return SUBS[kind].reduce((a, b) => (v(b) > v(a) + 0.02 ? b : a)).k;
}

/** 画素の並びに合わせて、拡大する位置を決める。スマートフォンでは赤・緑・青が 1 つずつ入る所を中央にする */
export function snap(kind: Kind, u: number, v: number): P2 {
  const [gx, gy] = GRID[kind];
  let i = Math.floor(u * gx);
  const j = Math.floor(v * gy);
  if (kind === 'tv') return [(i + 0.5) / gx, (j + 0.5) / gy];
  if ((i + j) % 2) i--;
  return [(i + 1) / gx, (j + 0.21) / gy];
}

/** 多角形を直線の片側で切る。side が 0 以上の点を残す */
export function cut(poly: readonly P2[], side: (p: P2) => number): P2[] {
  const out: P2[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const [x, y] = [side(a), side(b)];
    if (x >= 0) out.push(a);
    if (x * y < 0) {
      const t = x / (x - y);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  });
  return out;
}
