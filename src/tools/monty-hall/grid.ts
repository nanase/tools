/** 地図の升目と、断面のグラフの点。条件ごとに、乱数で勝負した結果を数える */
import { axisValues, withValue } from './axis';
import { quick, type Rnd, Tally } from './game';
import type { Key, Values } from './params';
import { type Odds, odds, type Rule, valid } from './rule';

/** 1 マスで数える勝負の数の上限。マスが MANY より多いときは減らす */
const GAMES = 1000,
  GAMES_MANY = 400,
  MANY = 3000;
/** 断面の点 1 つで数える勝負の数の上限 */
const ROW_GAMES = 800;
/** 1 コマに進める勝負の数。初めは 1 マスずつ現れ、だんだん速くする */
const SLOWEST = 24,
  FASTEST = 9000,
  GROWTH = 0.03;

export interface Cell {
  r: Rule;
  o: Odds;
  /** 成り立つ条件で、選び直す機会があるか */
  ok: boolean;
  t: Tally;
}
const cell = (r: Rule): Cell => {
  const o = odds(r);
  return { r, o, ok: valid(r) && Number.isFinite(o.stay), t: new Tally() };
};
const trial = (c: Cell, rnd: Rnd): void => {
  if (c.ok) c.t.add(quick(c.o, c.r, rnd), c.r.lose);
};
function shuffled(n: number, rnd: Rnd): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Grid {
  xs: number[] = [];
  ys: number[] = [];
  /** 左下から右へ、次に上へ並べたマス */
  cells: Cell[] = [];
  /** 断面のグラフの項目・値・点 */
  cut: Key = 'a';
  cutValues: number[] = [];
  row: Cell[] = [];
  private order: number[] = [];
  private head = 0;

  constructor(private readonly rnd: Rnd) {}

  build(r: Rule, v: Values, kx: Key, ky: Key, wide: boolean): void {
    this.xs = axisValues(kx, v, [kx, ky], wide);
    this.ys = axisValues(ky, v, [kx, ky], wide);
    this.cells = this.ys.flatMap((y) => this.xs.map((x) => cell(withValue(withValue(r, kx, x), ky, y))));
    this.order = shuffled(this.cells.length, this.rnd);
    this.head = 0;
  }
  /** 断面を k に沿って作る。成り立つ条件が 1 つしかなく、もう一方の項目なら線になるときは、そちらにする */
  slice(r: Rule, v: Values, k: Key, other: Key, wide: boolean): void {
    const make = (q: Key): [number[], Cell[]] => {
        const list = axisValues(q, v, [k, other], wide);
        return [list, list.map((x) => cell(withValue(r, q, x)))];
      },
      some = (row: Cell[]): boolean => row.filter((c) => c.ok).length > 1;
    let [list, row] = make(k);
    this.cut = k;
    if (!some(row)) {
      const alt = make(other);
      if (some(alt[1])) {
        [list, row] = alt;
        this.cut = other;
      }
    }
    this.cutValues = list;
    this.row = row;
  }

  private get goal(): number {
    return this.cells.length * (this.cells.length > MANY ? GAMES_MANY : GAMES);
  }
  /** 1 コマ分の勝負を進める。数え終えたら false */
  step(): boolean {
    const { head, goal, cells, order, rnd } = this;
    if (head >= goal) return false;
    const k = Math.min(goal - head, FASTEST, Math.max(SLOWEST, Math.round(head * GROWTH)));
    for (let i = head; i < head + k; i++) trial(cells[order[i % order.length]], rnd);
    this.head += k;
    for (const c of this.row) if (c.t.n < ROW_GAMES) for (let i = 0; i < 2; i++) trial(c, rnd);
    return this.head < goal;
  }
  /** 途中を見せずに、あらましが分かるまで数える（動きを減らす設定） */
  rush(): void {
    for (const c of this.cells) for (let i = 0; i < 60; i++) trial(c, this.rnd);
    for (const c of this.row) for (let i = 0; i < 400; i++) trial(c, this.rnd);
    this.head = this.goal;
  }
}

/** 変える場合と変えない場合の勝率の差。exact なら理論値、違えば数えた結果。まだ数えていなければ null */
export function gap(c: Cell, exact: boolean): number | null {
  if (!c.ok) return null;
  if (exact) return c.o.swap - c.o.stay;
  return c.t.n ? (c.t.swap - c.t.stay) / c.t.n : null;
}
/** 色の濃さ（0〜1）。差が偶然のばらつきに埋もれている間は薄くする */
export function strength(c: Cell, d: number, exact: boolean): number {
  const a = Math.abs(d),
    noise = exact ? 0 : (1.6 * Math.sqrt(c.t.swap + c.t.stay)) / c.t.n;
  return Math.min(1, a) ** 0.8 * (a < noise ? (a / noise) ** 2 : 1);
}
type XY = [x: number, y: number];
/** a と b の間で、差の符号が変わる場所（0〜1）。割合だけが違うときは式で追い、扉の数が違うときは直線とみなす */
function crossing(a: Cell, b: Cell, da: number, db: number): number {
  const [p, q] = [a.r, b.r];
  if (p.n !== q.n || p.k !== q.k || p.m !== q.m) return da / (da - db);
  const mix = (u: number, v: number, t: number): number => u + (v - u) * t;
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 16; i++) {
    const t = (lo + hi) / 2,
      o = odds({ ...p, q: mix(p.q, q.q, t), a: mix(p.a, q.a, t), b: mix(p.b, q.b, t) });
    if (o.swap - o.stay - 1e-9 > 0 === da > 0) lo = t;
    else hi = t;
  }
  return (lo + hi) / 2;
}
/** どちらも同じになる境目の線分。座標はマスの番号で、差の符号が変わる所をマスの間でつなぐ */
export function border(cells: readonly Cell[], nx: number, ny: number): [XY, XY][] {
  const out: [XY, XY][] = [];
  for (let j = 0; j + 1 < ny; j++)
    for (let i = 0; i + 1 < nx; i++) {
      const at: XY[] = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ],
        c = at.map(([x, y]) => cells[y * nx + x]),
        d = c.map((x) => gap(x, true));
      if (d.includes(null)) continue;
      const hit: XY[] = [];
      for (let e = 0; e < 4; e++) {
        /* 差がちょうど 0 のマスは、変えないほうの側とみなす */
        const a = (d[e] ?? 0) - 1e-9,
          b = (d[(e + 1) % 4] ?? 0) - 1e-9;
        if (a > 0 === b > 0) continue;
        const p = at[e],
          q = at[(e + 1) % 4],
          t = crossing(c[e], c[(e + 1) % 4], a, b);
        hit.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
      if (hit.length === 2) out.push([hit[0], hit[1]]);
    }
  return out;
}
