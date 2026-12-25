/** 最短の道の探し方。どれも、交差点を確定した順に記録する */
import { costOf, type Metric, type Network } from './network';

export type Method = 'dijkstra' | 'astar' | 'bi' | 'greedy' | 'bfs';
export const METHODS: readonly (readonly [Method, string])[] = [
  ['dijkstra', 'ダイクストラ法'],
  ['astar', 'A* 探索'],
  ['bi', '双方向探索'],
  ['greedy', '貪欲最良優先探索'],
  ['bfs', '幅優先探索'],
];

export interface Query {
  start: number;
  goal: number;
  metric: Metric;
  /** 通行止めの道 */
  closed?: ReadonlySet<number>;
  /** A* 探索の見積もりに掛ける倍率 */
  weight?: number;
}

export interface Result {
  /** 確定した順の交差点 */
  order: Int32Array;
  /** 1 なら、双方向探索で目的地の側から確定した */
  side: Uint8Array;
  /** 確定したときの、出発点（side が 1 なら目的地）からの長さか時間 */
  reach: Float64Array;
  /** 見つけた道の交差点と道 */
  nodes: number[];
  roads: number[];
  cost: number;
  found: boolean;
}

/** 値の小さい順に取り出す二分ヒープ */
class Heap {
  private readonly keys: number[] = [];
  private readonly items: number[] = [];

  get size(): number {
    return this.keys.length;
  }
  /** 次に取り出す値 */
  get top(): number {
    return this.keys[0];
  }

  push(key: number, item: number): void {
    const { keys, items } = this;
    let i = keys.length;
    while (i) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      keys[i] = keys[p];
      items[i] = items[p];
      i = p;
    }
    keys[i] = key;
    items[i] = item;
  }

  pop(): number {
    const { keys, items } = this,
      first = items[0],
      key = keys.pop() as number,
      item = items.pop() as number,
      n = keys.length;
    if (!n) return first;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && keys[c + 1] < keys[c]) c++;
      if (keys[c] >= key) break;
      keys[i] = keys[c];
      items[i] = items[c];
      i = c;
    }
    keys[i] = key;
    items[i] = item;
    return first;
  }
}

/** 残りの見積もり。距離なら直線距離、所要時間なら最も速い道を直線で走った時間。どちらも実際の道より大きくならない */
export function estimate(n: Network, metric: Metric, goal: number): (v: number) => number {
  const per = metric === 'dist' ? 1 : 3.6 / n.vmax,
    x = n.xs[goal],
    y = n.ys[goal];
  return (v) => Math.hypot(n.xs[v] - x, n.ys[v] - y) * per;
}

/** 計算の丸めで、同じ長さの道を短いと数えないための幅 */
const EPS = 1e-9;

const costs = (n: Network, q: Query): Float64Array =>
  Float64Array.from(n.roads, (r, k) => (q.closed?.has(k) ? Infinity : costOf(r, q.metric)));

/** 道 k の、v でない側の端 */
const other = (n: Network, k: number, v: number): number => (n.roads[k].a === v ? n.roads[k].b : n.roads[k].a);

export function search(n: Network, how: Method, q: Query): Result {
  if (how === 'bi') return bidirectional(n, q);
  const { start, goal } = q,
    size = n.xs.length,
    cost = costs(n, q),
    h = estimate(n, q.metric, goal),
    weight = how === 'astar' ? (q.weight ?? 1) : 0,
    dist = new Float64Array(size).fill(Infinity),
    hops = new Int32Array(size),
    from = new Int32Array(size).fill(-1),
    done = new Uint8Array(size),
    order: number[] = [],
    heap = new Heap();
  /** 確定する順番を決める値 */
  const rank = (v: number): number => {
    if (how === 'bfs') return hops[v];
    if (how === 'greedy') return h(v);
    return weight ? dist[v] + weight * h(v) : dist[v];
  };
  /** 道 k を通って v から u へ行くほうが、今の候補より良いか */
  const better = (v: number, u: number, k: number): boolean => {
    if (dist[u] === Infinity) return true;
    if (how === 'bfs') return hops[v] + 1 < hops[u];
    return how !== 'greedy' && dist[v] + cost[k] < dist[u] - EPS;
  };
  dist[start] = 0;
  heap.push(rank(start), start);
  while (heap.size) {
    const v = heap.pop();
    if (done[v]) continue;
    done[v] = 1;
    order.push(v);
    if (v === goal) break;
    for (let e = n.head[v]; e < n.head[v + 1]; e++) {
      const u = n.to[e],
        k = n.via[e],
        r = n.roads[k];
      if (done[u] || cost[k] === Infinity || (r.one && r.a !== v) || !better(v, u, k)) continue;
      dist[u] = dist[v] + cost[k];
      hops[u] = hops[v] + 1;
      from[u] = k;
      heap.push(rank(u), u);
    }
  }
  const nodes: number[] = [],
    roads: number[] = [],
    found = !!done[goal];
  if (found) {
    let v = goal;
    nodes.push(v);
    while (v !== start) {
      const k = from[v];
      roads.push(k);
      v = other(n, k, v);
      nodes.push(v);
    }
    nodes.reverse();
    roads.reverse();
  }
  return {
    order: Int32Array.from(order),
    side: new Uint8Array(order.length),
    reach: Float64Array.from(order, (v) => dist[v]),
    nodes,
    roads,
    cost: found ? dist[goal] : Infinity,
    found,
  };
}

/** 双方向探索。両側の次の候補の和が、見つけた最短の長さ以上になったら止める */
function bidirectional(n: Network, q: Query): Result {
  const { start, goal } = q,
    size = n.xs.length,
    cost = costs(n, q),
    dist = [0, 1].map(() => new Float64Array(size).fill(Infinity)),
    from = [0, 1].map(() => new Int32Array(size).fill(-1)),
    done = [0, 1].map(() => new Uint8Array(size)),
    heaps = [new Heap(), new Heap()],
    order: number[] = [],
    side: number[] = [],
    reach: number[] = [];
  dist[0][start] = 0;
  dist[1][goal] = 0;
  heaps[0].push(0, start);
  heaps[1].push(0, goal);
  let best = start === goal ? 0 : Infinity,
    meet = start === goal ? start : -1;
  /** 値が古くなった候補を捨てて、次に確定する値を先頭に出す */
  const tidy = (i: number): number => {
    const heap = heaps[i];
    while (heap.size) {
      const key = heap.top,
        v = heap.pop();
      if (done[i][v] || key > dist[i][v] + EPS) continue;
      heap.push(key, v);
      return key;
    }
    return Infinity;
  };
  for (;;) {
    const top = [tidy(0), tidy(1)];
    if (top[0] + top[1] >= best || top[0] === Infinity || top[1] === Infinity) break;
    const i = top[0] <= top[1] ? 0 : 1,
      v = heaps[i].pop();
    done[i][v] = 1;
    order.push(v);
    side.push(i);
    reach.push(dist[i][v]);
    for (let e = n.head[v]; e < n.head[v + 1]; e++) {
      const u = n.to[e],
        k = n.via[e],
        r = n.roads[k];
      /* 目的地の側は、一方通行を逆にたどる */
      if (cost[k] === Infinity || (r.one && (i ? r.b : r.a) !== v)) continue;
      const d = dist[i][v] + cost[k];
      if (!done[i][u] && d < dist[i][u] - EPS) {
        dist[i][u] = d;
        from[i][u] = k;
        heaps[i].push(d, u);
      }
      if (dist[0][u] + dist[1][u] < best) {
        best = dist[0][u] + dist[1][u];
        meet = u;
      }
    }
  }
  const nodes: number[] = [],
    roads: number[] = [];
  if (meet >= 0) {
    for (let v = meet; v !== start; ) {
      const k = from[0][v];
      roads.push(k);
      nodes.push(v);
      v = other(n, k, v);
    }
    nodes.push(start);
    nodes.reverse();
    roads.reverse();
    for (let v = meet; v !== goal; ) {
      const k = from[1][v];
      roads.push(k);
      v = other(n, k, v);
      nodes.push(v);
    }
  }
  return {
    order: Int32Array.from(order),
    side: Uint8Array.from(side),
    reach: Float64Array.from(reach),
    nodes,
    roads,
    cost: best,
    found: meet >= 0,
  };
}
