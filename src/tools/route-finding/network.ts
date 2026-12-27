/** 道路網。交差点が頂点、道が辺。座標と長さは m、速さは km/h */
export type Metric = 'dist' | 'time';
/** 0 細い道・1 主な道・2 幹線道路・3 自動車専用道路 */
export type RoadClass = 0 | 1 | 2 | 3;

export interface Road {
  a: number;
  b: number;
  cls: RoadClass;
  /** a から b への一方通行 */
  one: boolean;
  /** 曲がった道の途中の点（x, y の並び。端は含めない） */
  mid: number[];
  len: number;
  kmh: number;
}

export interface Network {
  W: number;
  H: number;
  xs: Float64Array;
  ys: Float64Array;
  roads: Road[];
  /** 交差点 v につながる道は via[head[v]] から via[head[v + 1] - 1] まで。to は、その道の向こうの交差点 */
  head: Int32Array;
  to: Int32Array;
  via: Int32Array;
  /** 最も速い道の速さ */
  vmax: number;
}

/** 道の種類ごとの速さ [km/h]。3 つの街の最高速度の中央値（SOURCES.md） */
export const SPEEDS: Readonly<Record<RoadClass, number>> = { 0: 30, 1: 40, 2: 50, 3: 60 };

/** 交差点 v から道 r へ入れるか。back なら、一方通行を逆にたどる（双方向探索の目的地の側） */
export const canEnter = (r: Road, v: number, back = false): boolean => !r.one || (back ? r.b : r.a) === v;

/** 道を通る長さ [m] か時間 [s] */
export const costOf = (r: Road, m: Metric): number => (m === 'dist' ? r.len : r.len / (r.kmh / 3.6));

/** 道の形（x, y の並び）。a から b へ向かう */
export const lineOf = (n: Network, k: number): number[] => {
  const r = n.roads[k];
  return [n.xs[r.a], n.ys[r.a], ...r.mid, n.xs[r.b], n.ys[r.b]];
};

/** 交差点ごとにつながる道の表を作る */
export function connect(n: Omit<Network, 'head' | 'to' | 'via' | 'vmax'>): Network {
  const size = n.xs.length,
    head = new Int32Array(size + 1);
  for (const r of n.roads) {
    head[r.a + 1]++;
    head[r.b + 1]++;
  }
  for (let i = 0; i < size; i++) head[i + 1] += head[i];
  const at = head.slice(),
    to = new Int32Array(head[size]),
    via = new Int32Array(head[size]);
  n.roads.forEach((r, k) => {
    to[at[r.a]] = r.b;
    via[at[r.a]++] = k;
    to[at[r.b]] = r.a;
    via[at[r.b]++] = k;
  });
  return { ...n, head, to, via, vmax: Math.max(...n.roads.map((r) => r.kmh)) };
}

/** 点に最も近い交差点 */
export function nearNode(n: Network, x: number, y: number): number {
  let best = 0,
    d = Infinity;
  for (let i = 0; i < n.xs.length; i++) {
    const e = (n.xs[i] - x) ** 2 + (n.ys[i] - y) ** 2;
    if (e < d) {
      d = e;
      best = i;
    }
  }
  return best;
}

/** 点に最も近い道と、そこまでの距離 [m] */
export function nearRoad(n: Network, x: number, y: number): { road: number; dist: number } {
  let road = -1,
    d = Infinity;
  for (let k = 0; k < n.roads.length; k++) {
    const p = lineOf(n, k);
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2],
        ay = p[i - 1],
        dx = p[i] - ax,
        dy = p[i + 1] - ay,
        t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))),
        e = (ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2;
      if (e < d) {
        d = e;
        road = k;
      }
    }
  }
  return { road, dist: Math.sqrt(d) };
}

/** 矢印キーの向き（dx, dy）で v の次に当たる交差点。その向きになければ v のまま。skip（もう一方のピンの交差点）は飛ばす */
export function stepNode(n: Network, v: number, dx: number, dy: number, skip = -1): number {
  let best = v,
    score = Infinity;
  for (let i = 0; i < n.xs.length; i++) {
    if (i === skip) continue;
    const x = n.xs[i] - n.xs[v],
      y = n.ys[i] - n.ys[v],
      along = x * dx + y * dy,
      off = Math.abs(x * dy) + Math.abs(y * dx);
    /* 隣の車線のような近すぎる点と、横へ外れた点を除く */
    if (along > 20 && off < along && along + 2 * off < score) {
      score = along + 2 * off;
      best = i;
    }
  }
  return best;
}

/** 互いに行き来できる交差点のうち、最も大きいまとまりを 1 にする。このまとまりの中なら、どの 2 点にも道がある */
export function mainGroup(size: number, roads: readonly { a: number; b: number; one: boolean }[]): Uint8Array {
  const out: number[][] = Array.from({ length: size }, () => []),
    back: number[][] = Array.from({ length: size }, () => []);
  for (const { a, b, one } of roads) {
    out[a].push(b);
    back[b].push(a);
    if (!one) {
      out[b].push(a);
      back[a].push(b);
    }
  }
  const reach = (g: number[][], s: number): Uint8Array => {
    const seen = new Uint8Array(size),
      stack = [s];
    seen[s] = 1;
    for (let v = stack.pop(); v !== undefined; v = stack.pop())
      for (const u of g[v])
        if (!seen[u]) {
          seen[u] = 1;
          stack.push(u);
        }
    return seen;
  };
  const tried = new Uint8Array(size);
  let best = new Uint8Array(size),
    count = 0;
  for (let i = 0; i < size && count < size / 2; i++) {
    if (tried[i] || !out[i].length) continue;
    const back1 = reach(back, i),
      both = reach(out, i).map((v, j) => v & back1[j]);
    let c = 0;
    both.forEach((v, j) => {
      if (!v) return;
      c++;
      tried[j] = 1;
    });
    if (c > count) {
      count = c;
      best = both;
    }
  }
  return best;
}
