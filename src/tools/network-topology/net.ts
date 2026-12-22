/** グラフ（ノードとエッジ）と、図の上の座標。距離は 1 ホップを 1 と数える */

export type XY = [number, number];
export type Pair = readonly [number, number];

export interface Edge {
  /** 両端のノード（a < b） */
  readonly a: number;
  readonly b: number;
  /** Net.edges の中の番号 */
  i: number;
  /** 曲げの大きさ。0 なら直線 */
  h: number;
}

const mkEdge = (a: number, b: number): Edge => ({ a: Math.min(a, b), b: Math.max(a, b), i: 0, h: 0 });
/** エッジの曲げの大きさ */
const BEND = 0.34;
/** ノードの中心からこれより近くを通るエッジは曲げる */
const NEAR = 0.035;

export class Net {
  edges: Edge[] = [];
  /** ノードごとの [隣, エッジ]。隣の番号の順 */
  adj: [number, Edge][][] = [];
  /** dist[u][v] は u から v までの最短のホップ数。届かなければ −1 */
  dist: Int16Array[] = [];

  /**
   * @param n ノードの数
   * @param pos ノードの座標。計算だけに使うときは空でよい
   * @param pairs エッジの両端。向きの違いと重なりは 1 本にまとめ、両端が同じものは除く
   */
  constructor(
    readonly n: number,
    readonly pos: XY[],
    pairs: readonly Pair[],
  ) {
    this.setEdges(pairs);
  }

  /** エッジを入れ替える。前からある組は同じ Edge を使う */
  setEdges(pairs: readonly Pair[]): void {
    const old = new Map(this.edges.map((e) => [e.a * this.n + e.b, e])),
      next = new Map<number, Edge>();
    for (const [a, b] of pairs) {
      const k = Math.min(a, b) * this.n + Math.max(a, b);
      if (a !== b && !next.has(k)) next.set(k, old.get(k) ?? mkEdge(a, b));
    }
    this.edges = [...next.values()];
    this.build();
  }

  private build(): void {
    this.adj = Array.from({ length: this.n }, () => []);
    this.edges.forEach((e, i) => {
      e.i = i;
      this.adj[e.a].push([e.b, e]);
      this.adj[e.b].push([e.a, e]);
    });
    for (const l of this.adj) l.sort((x, y) => x[0] - y[0]);
    this.dist = this.adj.map((_, s) => {
      const d = new Int16Array(this.n).fill(-1),
        q = [s];
      d[s] = 0;
      for (const u of q)
        for (const [v] of this.adj[u])
          if (d[v] < 0) {
            d[v] = d[u] + 1;
            q.push(v);
          }
      return d;
    });
    this.bend();
  }

  get connected(): boolean {
    return this.dist[0].every((d) => d >= 0);
  }

  /** ほかのノードの真上を通るエッジは曲げて、別のエッジに見えないようにする */
  bend(): void {
    const P = this.pos;
    if (!P.length) return;
    for (const e of this.edges) {
      const [ax, ay] = P[e.a],
        dx = P[e.b][0] - ax,
        dy = P[e.b][1] - ay,
        len2 = dx * dx + dy * dy || 1e-9;
      const over = P.some(([x, y], i) => {
        if (i === e.a || i === e.b) return false;
        const t = ((x - ax) * dx + (y - ay) * dy) / len2;
        return t > 0.02 && t < 0.98 && Math.hypot(ax + dx * t - x, ay + dy * t - y) < NEAR;
      });
      e.h = over ? BEND : 0;
    }
  }

  /** エッジの a の側から s（0〜1）の点 */
  on(e: Edge, s: number): XY {
    const a = this.pos[e.a],
      b = this.pos[e.b],
      dx = b[0] - a[0],
      dy = b[1] - a[1];
    /* 長いエッジでも、曲げの高さは長さ 1 のときまでに抑える */
    const k = e.h ? (2 * s * (1 - s) * e.h) / Math.max(1, Math.hypot(dx, dy)) : 0;
    return [a[0] + dx * s - dy * k, a[1] + dy * s + dx * k];
  }

  find(a: number, b: number): Edge | undefined {
    return this.adj[a].find(([v]) => v === b)?.[1];
  }

  pairs(): Pair[] {
    return this.edges.map((e) => [e.a, e.b]);
  }

  /** つないだら true。両端が同じか、もうつながっていれば false */
  add(a: number, b: number): boolean {
    if (a === b || this.find(a, b)) return false;
    this.setEdges([...this.pairs(), [a, b]]);
    return true;
  }

  remove(e: Edge): void {
    this.setEdges(this.pairs().filter((_, i) => this.edges[i] !== e));
  }

  clone(): Net {
    return new Net(
      this.n,
      this.pos.map(([x, y]) => [x, y]),
      this.pairs(),
    );
  }
}
