/**
 * 端子の格子の上の回路と、その電圧・電流。単位は V・mA・kΩ。
 * 導線は 0 Ω とし、導線でつながった端子を 1 つの節点にまとめて解く（節点電圧法）
 */
export const COLS = 3;
export const ROWS = 3;
export type Kind = 'bat' | 'res' | 'wire';
/** 部品。電池は a が −、b が ＋ */
export interface Part {
  readonly id: string;
  readonly k: Kind;
  a: number;
  b: number;
  /** 電池は起電力、抵抗器は抵抗。導線は 0 */
  v: number;
}
export interface Sol {
  /** 端子の電圧。つながっているまとまりごとに、最も低い端子を 0 V とする */
  v: number[];
  /** 部品の a から b へ流れる電流 */
  i: Map<string, number>;
  /** 端子が属するまとまりの番号。同じ番号なら、部品をたどって行き来できる */
  comp: number[];
  /** 電流が大きすぎる部品 */
  hot: Set<string>;
}
export const node = (c: number, r: number): number => r * COLS + c;
export const col = (n: number): number => n % COLS;
export const row = (n: number): number => Math.floor(n / COLS);

/** これを超えたら、ショートなどの大きすぎる電流とみなす [mA] */
export const HOT = 200;
/** これより小さい電流は、計算の誤差とみなして 0 にする [mA] */
const TINY = 1e-4;
/** 1.5 V の乾電池 1 本の内部抵抗 [kΩ]。出典は design/pages/circuit-laws.md */
export const CELL = 2e-4;
/** 大きすぎる電流が流れないときの内部抵抗 [kΩ]。並列の電池へ電流を等しく分けるためだけの、電圧がほぼ下がらない値 */
export const FINE = 1e-5;
/** 電池の内部抵抗 [kΩ]。1.5 V の電池を直列にしたものとみなす */
const inner = (volt: number, real: boolean): number => (Math.max(volt, 0.1) / 1.5) * (real ? CELL : FINE);

/** つながっているものを 1 つの番号にまとめる */
function groups(n: number): { of: (x: number) => number; join: (a: number, b: number) => void } {
  const up = Array.from({ length: n }, (_, i) => i);
  const of = (x: number): number => {
    let y = x;
    while (up[y] !== y) y = up[y];
    return y;
  };
  return {
    of,
    join: (a, b) => {
      up[of(a)] = of(b);
    },
  };
}

interface Arc {
  a: number;
  b: number;
  /** コンダクタンス [mS] */
  g: number;
  /** a から b へ押し出す起電力 [V] */
  e: number;
}
/**
 * 節点の電圧を、節点ごとの電流の和が 0 になる連立方程式から求める。into は節点に外から入る電流。
 * つながっていないまとまりの間の電圧は決まらないので、まとまりごとに 1 つの節点を 0 V に固定する
 */
function nodal(n: number, arcs: readonly Arc[], into: readonly number[]): number[] {
  const g = groups(n);
  for (const q of arcs) g.join(q.a, q.b);
  const free = Array.from({ length: n }, (_, i) => i).filter((i) => g.of(i) !== i),
    at = new Map(free.map((x, i) => [x, i])),
    N = free.length,
    m = free.map((x) => [...new Array<number>(N).fill(0), into[x]]);
  for (const q of arcs)
    for (const [x, y, s] of [
      [at.get(q.a), at.get(q.b), -1],
      [at.get(q.b), at.get(q.a), 1],
    ] as const) {
      if (x === undefined) continue;
      m[x][x] += q.g;
      if (y !== undefined) m[x][y] -= q.g;
      m[x][N] += s * q.e * q.g;
    }
  for (let c = 0; c < N; c++) {
    let p = c;
    for (let r = c + 1; r < N; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < N; r++) {
      const f = r === c ? 0 : m[r][c] / m[c][c];
      if (f) for (let k = c; k <= N; k++) m[r][k] -= f * m[c][k];
    }
  }
  const v = new Array<number>(n).fill(0);
  for (const [i, x] of free.entries()) v[x] = m[i][N] / m[i][i];
  return v;
}

/** 部品から、端子の電圧と部品の電流を求める。どんなつなぎ方でも、すべての値が有限になる */
export function solve(parts: readonly Part[], n = COLS * ROWS): Sol {
  const all = groups(n),
    net = groups(n);
  for (const p of parts) {
    all.join(p.a, p.b);
    if (p.k === 'wire') net.join(p.a, p.b);
  }
  const comp = Array.from({ length: n }, (_, i) => all.of(i)),
    i = new Map<string, number>(),
    zero = new Array<number>(n).fill(0);
  /** real は、実物の内部抵抗で解くまとまり */
  const run = (real: ReadonlySet<number>): number[] => {
    const arcs = parts
      .filter((p) => p.k !== 'wire')
      .map((p) => ({
        id: p.id,
        a: net.of(p.a),
        b: net.of(p.b),
        g: 1 / (p.k === 'res' ? p.v : inner(p.v, real.has(comp[p.a]))),
        e: p.k === 'bat' ? p.v : 0,
      }));
    const u = nodal(n, arcs, zero);
    for (const q of arcs) i.set(q.id, (u[q.a] - u[q.b] + q.e) * q.g);
    return u;
  };
  const cur = (p: Part): number => i.get(p.id) ?? 0;
  let u = run(new Set());
  /* 電流が大きすぎるまとまりだけ、実物の内部抵抗を入れて解き直す */
  const real = new Set(parts.filter((p) => p.k === 'bat' && Math.abs(cur(p)) > HOT).map((p) => comp[p.a]));
  if (real.size) u = run(real);
  /* 導線の電流は、どの導線も同じ抵抗とみなして、まとめた節点の中で分ける */
  const into = [...zero],
    wires = parts.filter((p) => p.k === 'wire');
  for (const p of parts) {
    if (p.k === 'wire') continue;
    into[p.a] -= cur(p);
    into[p.b] += cur(p);
  }
  const w = nodal(
    n,
    wires.map((p) => ({ a: p.a, b: p.b, g: 1, e: 0 })),
    into,
  );
  for (const p of wires) i.set(p.id, w[p.a] - w[p.b]);
  for (const [k, x] of i) if (Math.abs(x) < TINY) i.set(k, 0);
  const low = new Map<number, number>();
  for (let k = 0; k < n; k++) low.set(comp[k], Math.min(low.get(comp[k]) ?? Infinity, u[net.of(k)]));
  return {
    v: comp.map((c, k) => u[net.of(k)] - (low.get(c) ?? 0)),
    i,
    comp,
    hot: new Set(parts.filter((p) => Math.abs(cur(p)) > HOT).map((p) => p.id)),
  };
}
/** 端子に流れ込む電流（正）と流れ出す電流（負） */
export function flows(parts: readonly Part[], s: Sol, n: number): { p: Part; i: number }[] {
  return parts
    .filter((p) => p.a === n || p.b === n)
    .map((p) => ({ p, i: (s.i.get(p.id) ?? 0) * (p.b === n ? 1 : -1) }));
}
/** 端子 b から見た端子 a の電圧。間が部品でつながっていなければ決まらないので null */
export const between = (s: Sol, a: number, b: number): number | null =>
  s.comp[a] === s.comp[b] ? s.v[a] - s.v[b] : null;
/** 端子につながる部品の数。3 つ以上なら分岐点 */
export const degree = (parts: readonly Part[], n: number): number => parts.filter((p) => p.a === n || p.b === n).length;

/** 導線だけでつながっているか */
function wired(parts: readonly Part[], a: number, b: number): boolean {
  const seen = new Set([a]);
  for (const n of seen)
    for (const p of parts) if (p.k === 'wire' && (p.a === n || p.b === n)) seen.add(p.a === n ? p.b : p.a);
  return seen.has(b);
}
/**
 * 端子 a と b が両端になる抵抗器。loose なら、導線の先の端子も両端とみなす。
 * 並列の抵抗器では、端子がちょうど合う方、今まで見ていた cur の順に選ぶ
 */
export function across(parts: readonly Part[], a: number, b: number, cur: string, loose: boolean): Part | undefined {
  const res = parts.filter((p) => p.k === 'res'),
    find = (same: (m: number, n: number) => boolean): Part[] =>
      res.filter((p) => (same(p.a, a) && same(p.b, b)) || (same(p.a, b) && same(p.b, a)));
  const far = loose ? find((m, n) => wired(parts, m, n)) : [];
  return find((m, n) => m === n)[0] ?? far.find((p) => p.id === cur) ?? far[0];
}
