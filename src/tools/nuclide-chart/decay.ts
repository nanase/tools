/**
 * 崩壊の連なり（崩壊系列）・原子の割合の時間変化（ベイトマンの式）・タイムラインの目盛り・崩壊で出るエネルギー。
 * DOM を使わない計算だけを置く（test/nuclide-chart.test.ts）
 */
import { lcgNrStep } from '@lib/num/rng';
import { ME_N, ME_P, type Nuclide, type Table } from './data';
import { mname, mshort, name } from './format';

/** 分岐。q は起点の核種から見て、この分岐を通る割合 */
export interface Edge {
  m: string;
  p: number;
  g: boolean;
  to: Nuclide;
  q: number;
}

/**
 * 系列の核種。p は起点の核種から見て、ここに来る割合。
 * fission は核分裂（自発核分裂と β 遅発核分裂）の割合、fissionName はその名前、untracked は行き先を追えない分岐（表にない核種・クラスター崩壊など）の割合、
 * omitted は省いた核種へ行く分岐の割合（どれも親から見た割合）
 */
export interface GNode {
  r: Nuclide;
  p: number;
  depth: number;
  out: Edge[];
  untracked: number;
  omitted: number;
  fission: number;
  fissionName: string;
  main: boolean;
  index: number;
}

export interface Graph {
  root: Nuclide;
  /** 親から子の順 */
  nodes: GNode[];
  by: Map<Nuclide, GNode>;
  /** 起点の核種から、割合の最も大きい分岐をたどった主な経路 */
  main: GNode[];
  /** 省く割合の下限 */
  cut: number;
}

/** r から始まる崩壊の枝分かれ。min は起点の核種から見た割合の下限で、これより少ない核種は省く */
export function graph(t: Table, r: Nuclide, min = 1e-3): Graph {
  const st = new Map<Nuclide, number>(),
    order: Nuclide[] = [];
  const edges = (x: Nuclide) => (x.k === 'S' ? [] : x.br);
  const dfs = (x: Nuclide): void => {
    st.set(x, 1);
    for (const b of edges(x)) {
      const c = t.child(x, b.m);
      if (c && !st.has(c)) dfs(c);
    }
    st.set(x, 2);
    order.push(x);
  };
  dfs(r);
  order.reverse();
  const idx = new Map(order.map((x, i) => [x, i])),
    cum = new Map([[r, 1]]),
    depth = new Map([[r, 0]]),
    nodes: GNode[] = [],
    by = new Map<Nuclide, GNode>();
  /* 後ろ向きの分岐（循環）は追わない。idx が小さい核種へ戻る分岐は、行き先を追えない分岐として数える */
  const fwd = (x: Nuclide, c: Nuclide | undefined): c is Nuclide =>
    !!c && (idx.get(c) ?? -1) > (idx.get(x) ?? Infinity);
  for (const x of order) {
    const p = cum.get(x) ?? 0;
    for (const b of edges(x)) {
      const c = t.child(x, b.m);
      if (fwd(x, c)) cum.set(c, (cum.get(c) ?? 0) + p * b.p);
    }
  }
  const keep = new Set([r]);
  for (const x of order)
    if (keep.has(x))
      for (const b of edges(x)) {
        const c = t.child(x, b.m);
        if (fwd(x, c) && (cum.get(c) ?? 0) >= min) keep.add(c);
      }
  for (const x of order) {
    if (!keep.has(x)) continue;
    const nd: GNode = {
      r: x,
      p: cum.get(x) ?? 0,
      depth: depth.get(x) ?? 0,
      out: [],
      untracked: 0,
      omitted: 0,
      fission: 0,
      fissionName: '',
      main: false,
      index: nodes.length,
    };
    for (const b of edges(x)) {
      const c = t.child(x, b.m),
        q = nd.p * b.p;
      if (!fwd(x, c)) {
        if (/SF$/.test(b.m)) {
          nd.fission += b.p;
          nd.fissionName = nd.fissionName && nd.fissionName !== mname(b.m) ? '核分裂' : mname(b.m);
        } else nd.untracked += b.p;
        continue;
      }
      if (!keep.has(c)) {
        nd.omitted += b.p;
        continue;
      }
      depth.set(c, Math.max(depth.get(c) ?? 0, nd.depth + 1));
      nd.out.push({ m: b.m, p: b.p, g: b.g, to: c, q });
    }
    nd.out.sort((a, b) => b.p - a.p);
    nodes.push(nd);
    by.set(x, nd);
  }
  const main: GNode[] = [];
  let c = by.get(r);
  while (c) {
    main.push(c);
    c.main = true;
    const e: Edge | undefined = c.out[0];
    c = e && e.p > Math.max(c.fission, c.untracked) ? by.get(e.to) : undefined;
  }
  return { root: r, nodes, by, main, cut: min };
}

/** 系列が 28 核種を超えないよう、省く割合の下限を 0.1 % から 1.5 倍ずつ上げる（15 % まで）。rare ならほぼ省かない */
export function chainFor(t: Table, r: Nuclide, rare: boolean): Graph {
  let cut = rare ? 1e-12 : 0.001,
    g = graph(t, r, cut);
  if (!rare)
    while (g.nodes.length > 28 && cut < 0.15) {
      cut *= 1.5;
      g = graph(t, r, cut);
    }
  return g;
}

/** ベイトマンの式に渡す系列。out の to は、nodes のどれかの r と同じもの */
export interface BNode {
  r: { t: number };
  out: readonly { to: unknown; p: number }[];
}

/**
 * 時刻 t の原子の割合（起点の核種を 1 とする）を返す関数。崩壊定数ごとの指数の和（ベイトマンの式）で持つので、
 * 時間を刻まずに（数値積分をせずに）解ける。係数は崩壊定数の差で割るため、同じ崩壊定数が並ぶと割れない。
 * そこで崩壊定数を添字ごとに 10⁻⁵ ずつずらす近似にする（ずれは半減期の 10 万分の 1 の桁）
 */
export function bateman(nodes: readonly BNode[]): (t: number) => number[] {
  const ix = new Map(nodes.map((n, i) => [n.r, i])),
    L = nodes.map((n, i) => (n.r.t === Infinity ? 0 : (Math.LN2 / n.r.t) * (1 + i * 1e-5))),
    C = nodes.map(() => new Map<number, number>()),
    inn: [number, number][][] = nodes.map(() => []);
  nodes.forEach((n, i) => {
    for (const e of n.out) {
      const j = ix.get(e.to as { t: number });
      if (j !== undefined) inn[j].push([i, e.p]);
    }
  });
  nodes.forEach((_, i) => {
    if (i === 0) {
      C[0].set(0, 1);
      return;
    }
    let sum = 0;
    for (const [q, p] of inn[i])
      for (const [j, c] of C[q]) {
        const d = L[i] - L[j],
          v = (p * L[q] * c) / (d || 1e-30);
        C[i].set(j, (C[i].get(j) ?? 0) + v);
        sum += v;
      }
    C[i].set(i, (C[i].get(i) ?? 0) - sum);
  });
  return (t) =>
    C.map((m) => {
      let s = 0;
      for (const [j, c] of m) s += c * Math.exp(-L[j] * t);
      return Math.max(0, Math.min(1, s));
    });
}

/** 系列の外へ出た原子の行き先。帯グラフの色（RGB）と、合計の欄の名前 */
export interface Sink {
  key: 'omit' | 'sf' | 'unknown';
  name: string;
  color: readonly [number, number, number];
  index: number;
}

const SINKS: readonly [Sink['key'], string, readonly [number, number, number], (n: GNode) => number][] = [
  ['omit', 'その他（省略した分岐）', [143, 149, 155], (n) => n.omitted],
  ['sf', '核分裂', [111, 181, 133], (n) => n.fission],
  ['unknown', 'その他（崩壊先を追えない分岐）', [173, 145, 183], (n) => n.untracked],
];

/**
 * 系列の核種と、系列の外へ出た原子（省いた分岐・自発核分裂・行き先を追えない分岐）の割合。
 * 外へ出た原子は、互いに別の吸収先として同じ連立方程式で解く。返す配列は nodes の順の後ろに sinks の順で並び、合計は 1
 */
export function populations(g: Graph): { at: (t: number) => number[]; sinks: Sink[] } {
  const nodes: { r: { t: number }; out: { to: unknown; p: number }[] }[] = g.nodes.map((n) => ({
      r: n.r,
      out: n.out.map((e) => ({ to: e.to, p: e.p })),
    })),
    sinks: Sink[] = [];
  for (const [key, nm0, color, portion] of SINKS) {
    if (!g.nodes.some((n) => portion(n) > 0)) continue;
    const r = { t: Infinity },
      index = nodes.length,
      fn = new Set(g.nodes.filter((n) => n.fission).map((n) => n.fissionName)),
      nm = key === 'sf' && fn.size === 1 ? [...fn][0] : nm0;
    sinks.push({ key, name: nm, color, index });
    nodes.push({ r, out: [] });
    g.nodes.forEach((n, i) => {
      if (portion(n) > 0) nodes[i].out.push({ to: r, p: portion(n) });
    });
  }
  /* 分岐の割合の丸め（合計が 1 から少しずれる）を親ごとに直す。省いた分岐も分母に入れる */
  for (const n of nodes) {
    const sum = n.out.reduce((v, e) => v + e.p, 0);
    if (sum) n.out = n.out.map((e) => ({ ...e, p: e.p / sum }));
  }
  const solve = bateman(nodes);
  return {
    sinks,
    at: (t) => {
      /* t = 0 では係数の打ち消しの誤差が残らないよう、起点の核種だけにする */
      if (t <= 0) return nodes.map((_, i) => (i === 0 ? 1 : 0));
      const p = solve(t),
        sum = p.reduce((a, b) => a + b, 0);
      return p.map((v) => v / sum);
    },
  };
}

/**
 * タイムラインの横軸。log(1 + t/τ) で配分し、τ は起点の核種の半減期の 1/8。右端は最も長い半減期の 16 倍。
 * 長い系列では、起点の核種の半減期 10 回分（log1p(80)）に横幅の 35 % 以上を割り当てる
 */
export class TimeAxis {
  readonly tau: number;
  readonly range: number;
  private static readonly PIVOT = Math.log1p(80);

  constructor(g: Graph) {
    const last = Math.max(...g.nodes.map((n) => (Number.isFinite(n.r.t) ? n.r.t : 0)));
    this.tau = g.root.t / 8;
    this.range = Math.log1p((last * 16) / this.tau);
  }

  private get split(): number {
    return Math.max(0.35, TimeAxis.PIVOT / this.range);
  }

  /** 横の位置 u（0〜1）の時刻 s */
  timeAt(u: number): number {
    const f = this.split,
      P = TimeAxis.PIVOT;
    return this.tau * Math.expm1(u <= f ? (u * P) / f : P + ((this.range - P) * (u - f)) / (1 - f));
  }

  /** 時刻 t の横の位置 */
  unitAt(t: number): number {
    const f = this.split,
      P = TimeAxis.PIVOT,
      l = Math.log1p(t / this.tau);
    return l <= P ? (f * l) / P : f + ((1 - f) * (l - P)) / (this.range - P);
  }

  /** 「時刻の選択」の項目: [s, 名前]。半減期の 1・2・10 回分と、タイムラインに入るきりのよい時刻 */
  jumps(rootT: number): [number, string][] {
    const out: [number, string][] = [
      [rootT, '半減期 1 回分'],
      [2 * rootT, '半減期 2 回分'],
      [10 * rootT, '半減期 10 回分'],
    ];
    const Y = 31556926;
    for (const [s, l] of [
      [1e-9, '1 ns'],
      [1e-6, '1 µs'],
      [0.001, '1 ms'],
      [1, '1 秒'],
      [60, '1 分'],
      [3600, '1 時間'],
      [86400, '1 日'],
      [7 * 86400, '7 日'],
      [30 * 86400, '30 日'],
      [Y, '1 年'],
      [10 * Y, '10 年'],
      [100 * Y, '100 年'],
      [1e4 * Y, '1 万年'],
      [1e8 * Y, '1 億年'],
      [1.38e10 * Y, '138 億年'],
    ] as const) {
      const u = this.unitAt(s);
      if (u > 0.01 && u < 1) out.push([s, l]);
    }
    return out;
  }
}

/** 系列の要約（ウラン 238 → α 8 回・β⁻ 6 回 → 鉛 206（安定）） */
export function summary(g: Graph): string {
  const counts = new Map<string, number>();
  for (const n of g.main.slice(0, -1)) {
    const m = mshort(n.out[0].m);
    counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  const end = g.main[g.main.length - 1],
    steps = [name(g.root)];
  if (counts.size) steps.push([...counts].map(([m, c]) => `${m} ${c} 回`).join('・'));
  if (g.main.length > 1) steps.push(name(end.r) + (end.r.k === 'S' ? '（安定）' : ''));
  if (end.fission && end.untracked) steps.push(`${end.fissionName}・その他（崩壊先を追えない分岐）`);
  else if (end.fission) steps.push(end.fissionName);
  else if (end.untracked) steps.push('崩壊先を追えない分岐');
  else if (end.r.k !== 'S') steps.push(end.omitted ? '以降は省略' : '崩壊先不明');
  return steps.join(' → ');
}

/** 崩壊 1 回で出るエネルギー keV（質量超過の差から）。分からなければ null */
export function qValue(r: Nuclide, m: string, c: Nuclide | undefined): number | null {
  if (!c || r.me == null || c.me == null) return null;
  const PM: Record<string, number> = { p: ME_P, n: ME_N, A: 2424.916, d: 13135.723, t: 14949.811 };
  let e = 0;
  for (const [, k, t] of m.replace(/^2?B[+-]/, '').matchAll(/(\d?)([pnAdt])/g)) e += (+k || 1) * PM[t];
  return r.me - c.me - e;
}

/** 動かす原子 1 つ。path は通る核種（追えない行き先は undefined）、times はそこへ着く時刻 s */
export interface Atom {
  path: (Nuclide | undefined)[];
  times: number[];
  /** マスの中での位置のずれ（−0.5〜0.5）と、まとめて進むときの遅れ ms */
  x: number;
  y: number;
  delay: number;
  /** 描くときの今の位置（path の添字。小数は移る途中） */
  index: number;
  to: number;
  last: number;
}

/** 系列を流れる原子を count 個作る。崩壊の時刻は指数分布で、種は固定（毎回同じ動き） */
export function seedAtoms(g: Graph, count = 96): Atom[] {
  let state = 239;
  /* 0 を出さないよう半目盛りずらす（Math.log に渡すため） */
  const rnd = () => {
    state = lcgNrStep(state);
    return (state + 0.5) / 4294967296;
  };
  return Array.from({ length: count }, () => {
    const path: (Nuclide | undefined)[] = [g.root],
      times = [0];
    let n: GNode | undefined = g.nodes[0],
      s = 0;
    while (n && Number.isFinite(n.r.t)) {
      s -= (Math.log(rnd()) * n.r.t) / Math.LN2;
      let p = rnd();
      const edge: Edge | undefined = n.out.find((e) => {
        p -= e.p;
        return p < 0;
      });
      times.push(s);
      path.push(edge?.to);
      n = edge ? g.by.get(edge.to) : undefined;
    }
    return {
      path,
      times,
      index: 0,
      to: -1,
      last: 0,
      x: (rnd() - 0.5) * 0.66,
      y: (rnd() - 0.5) * 0.68,
      delay: rnd() * 210,
    };
  });
}
