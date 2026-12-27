/**
 * B木のモデルの土台: 木の状態、ノードの確保と書き換え、コマの記録、読み込みと下り、コピーオンライトの書き直し。
 * 読み込みはノードを読んだ数、書き込みはノードを書き換えた数、比較はキーを比べた数である
 */

import type { Def, Kind, Stage } from './defs';
import type { Counts, Frame, Node, RunOpt } from './trace';

export const ZERO: Counts = { r: 0, w: 0, c: 0, s: 0, m: 0 };
interface Hl {
  r?: readonly number[];
  w?: readonly number[];
  bad?: number;
  cell?: readonly [number, number];
  hot?: readonly number[];
  got?: readonly number[];
  edge?: readonly [number, number];
}

export class Run {
  readonly kind: Kind;
  readonly m: number;
  readonly maxK: number;
  readonly minK: number;
  readonly rootK: number;
  readonly leafCopy: boolean;
  readonly freeEmpty: boolean;
  readonly bufCap: number;
  N: (Node | null)[] = [];
  root = -1;
  F: Frame[] = [];
  fno = 0;
  step: Stage = 0;
  tok = 0;
  nextI = 0;
  cnt: Counts = { ...ZERO };
  pgNext = 0;
  free: number[] = [];
  stale: number[] = [];
  out: number[] = [];
  cur: Frame['cur'] = null;
  maxDepth = 1;

  constructor(
    readonly def: Def,
    m: number,
    opt: RunOpt,
  ) {
    this.kind = def.kind;
    /* トップダウン分割は分けたあとの両方に下限を残すので、次数は偶数にする */
    this.m = this.kind === 'td' && m % 2 ? m + 1 : m;
    this.maxK = this.kind === 'bst' ? 1 : this.m - 1;
    /* B*木は容量の 2/3 以上、ほかは半分以上 */
    this.minK = this.kind === 'bs' ? Math.ceil((2 * this.m - 1) / 3) - 1 : Math.ceil(this.m / 2) - 1;
    /* B*木の根は分けたときに下限を満たす数まで持つ */
    this.rootK = this.kind === 'bs' ? 2 * Math.floor((2 * this.m - 2) / 3) : this.maxK;
    this.leafCopy = this.kind === 'bp' || this.kind === 'be';
    this.freeEmpty = !!opt.free && this.kind === 'bp';
    this.bufCap = Math.max(3, this.m);
    if (this.kind !== 'bst') this.root = this.node(true);
  }
  n(id: number): Node {
    return this.N[id] as Node;
  }
  capOf(id: number): number {
    return id === this.root ? this.rootK : this.maxK;
  }
  alloc(): number {
    return this.free.length ? (this.free.shift() as number) : this.pgNext++;
  }
  node(leaf: boolean): number {
    const id = this.N.length;
    this.N.push({ id, k: [], c: [], leaf, next: -1, buf: [], pg: this.alloc(), f: this.fno });
    return id;
  }
  /** 書き換える前に複製する。前のコマの部品は変えない */
  mut(id: number): Node {
    let v = this.n(id);
    if (v.f !== this.fno) {
      v = { ...v, k: v.k.slice(), c: v.c.slice(), buf: v.buf.slice(), f: this.fno };
      this.N[id] = v;
    }
    return v;
  }
  drop(id: number): void {
    const pg = this.n(id).pg;
    this.N[id] = null;
    this.free.push(pg);
  }
  depth(): number {
    let d = 0;
    const walk = (id: number, l: number): void => {
      if (id < 0) return;
      const v = this.N[id];
      if (!v) return;
      d = Math.max(d, l);
      for (const c of v.c) walk(c, l + 1);
    };
    walk(this.root, 1);
    return d;
  }
  fr(say: string, h: Hl = {}): void {
    this.F.push({
      N: this.N.slice(),
      root: this.root,
      say,
      r: h.r ?? [],
      w: h.w ?? [],
      bad: h.bad ?? -1,
      cell: h.cell ?? null,
      hot: h.hot ?? [],
      got: h.got ?? [],
      edge: h.edge ?? null,
      cur: this.cur,
      cnt: { ...this.cnt },
      next: this.nextI,
      s: this.step,
      tok: this.tok,
      out: this.out.slice(),
      stale: this.stale.slice(),
    });
    this.maxDepth = Math.max(this.maxDepth, this.depth());
    this.fno++;
  }
  /** ノードを読む */
  rd(id: number, say = ''): void {
    this.cnt.r++;
    if (this.cur) this.cur = { ...this.cur, at: id };
    this.fr(say, { r: [id] });
  }
  /** 下る枝を直前のコマに載せる */
  markEdge(id: number, i: number): void {
    const z = this.F[this.F.length - 1];
    if (z?.r.includes(id)) z.edge = [id, i];
  }
  /** ノードの中を二分探索する。eq なら等しいキーで止まる */
  scan(id: number, k: number, eq: boolean): { i: number; found: boolean } {
    const v = this.n(id);
    let lo = 0,
      hi = v.k.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1,
        x = v.k[mid];
      this.cnt.c++;
      if (k === x && eq) {
        this.fr(`${k} = ${x}`, { r: [id], cell: [id, mid] });
        return { i: mid, found: true };
      }
      this.fr(`${k} ${k < x ? '<' : k === x ? '=' : '>'} ${x}`, { r: [id], cell: [id, mid] });
      if (k < x) hi = mid;
      else lo = mid + 1;
    }
    return { i: lo, found: false };
  }
  parentOf(id: number): number {
    const st = [this.root];
    while (st.length) {
      const p = st.pop() as number,
        v = this.N[p];
      if (!v) continue;
      for (const c of v.c) {
        if (c === id) return p;
        if (c >= 0) st.push(c);
      }
    }
    return -1;
  }
  /** 根から葉へ下る */
  walk(k: number, eq: boolean): { path: number[]; id: number; i: number; found: boolean } {
    const path: number[] = [];
    let id = this.root;
    for (;;) {
      this.rd(id);
      const { i, found } = this.scan(id, k, eq);
      if (found) return { path, id, i, found };
      const v = this.n(id);
      if (v.leaf) {
        const j = this.leafCopy ? v.k.indexOf(k) : -1;
        return j >= 0 ? { path, id, i: j, found: true } : { path, id, i, found: false };
      }
      path.push(id);
      this.markEdge(id, i);
      id = v.c[i];
    }
  }
  insertSorted(id: number, k: number): void {
    const L = this.mut(id),
      j = L.k.findIndex((v) => v > k);
    L.k.splice(j < 0 ? L.k.length : j, 0, k);
  }
  /** コピーオンライト: 葉から根までを別のページへ書く */
  rewrite(ids: readonly number[]): void {
    for (const id of ids) {
      if (!this.N[id]) continue;
      const v = this.mut(id);
      this.stale.push(v.pg);
      v.pg = this.pgNext++;
      this.cnt.w++;
      this.fr('別のページへコピー', { w: [id] });
    }
    this.fr('根の切り替え', { w: [this.root] });
    this.free.push(...this.stale);
    this.stale = [];
  }
}
