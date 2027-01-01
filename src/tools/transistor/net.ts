/**
 * トランジスタの入った小さな回路を、時間を刻んで解く。節点解析・後退オイラー法・ニュートン法で、節点 0 が基準。
 * 共通の lib/circuit/net.ts はトランジスタを扱わず、接合の電圧も抑えないので、このページで別に置く
 */
import { solve } from '@lib/circuit/net';
import { bjt, type Flow, type Pol, RC, VT } from './bjt';

type Num = number | (() => number);
/** LED。電流は is・nv（n·VT）・直列の抵抗 rs で決まる */
export interface Junction {
  is: number;
  nv: number;
  rs: number;
}
/** 部品。電流は a から b への向きを正とする。トランジスタの電流は q に入る */
export type El =
  | { t: 'r'; a: number; b: number; r: Num }
  | { t: 'v'; a: number; b: number; v: (t: number) => number; rs: number }
  | { t: 'c'; a: number; b: number; c: Num }
  | ({ t: 'd'; a: number; b: number } & Junction)
  | { t: 'q'; c: number; b: number; e: number; pol: () => Pol; w?: () => number };
type Bjt = Extract<El, { t: 'q' }>;
type Two = Exclude<El, Bjt>;

/** どこにもつながらない節点でも解けるように、基準へ足すごく小さな通り道 [S] */
const LEAK = 1e-11,
  /** 曲線の傾きを求める電圧の差 [V] */
  DV = 1e-6,
  /** トランジスタの接合の電圧を抑え始める目安に使う電流 [A] */
  IS = 1e-14;
const num = (q: Num): number => (typeof q === 'number' ? q : q());
/** 接合の電圧が 1 回の計算で大きく動くと指数関数の値が跳ぶので、動きを対数に抑える */
function limit(v: number, old: number, nv: number, is: number): number {
  const crit = nv * Math.log(nv / (Math.SQRT2 * is));
  if (v <= crit || Math.abs(v - old) <= 2 * nv) return v;
  if (old <= 0) return nv * Math.log(Math.max(1.0001, v / nv));
  const a = 1 + (v - old) / nv;
  return a > 0 ? old + nv * Math.log(a) : crit;
}
/** LED の電圧 u [V] での電流 [A] と、その傾き */
function led({ is, nv, rs }: Junction, u: number): [number, number] {
  const at = (v: number): number => {
      if (v < 0) return is * (Math.exp(v / nv) - 1);
      /* 直列の抵抗を含めた電流を、対数で解く */
      let l = Math.log(Math.min(is * Math.exp(Math.min(80, v / nv)), v / rs) + 1e-30);
      for (let k = 0; k < 40; k++) {
        const i = Math.exp(l),
          f = nv * Math.log1p(i / is) + i * rs - v,
          s = Math.max(-2, Math.min(2, f / ((nv * i) / (i + is) + i * rs)));
        l -= s;
        if (Math.abs(s) < 1e-10) break;
      }
      return Math.exp(l);
    },
    i = at(u);
  return [i, Math.max(1e-12, (at(u + 1e-5) - i) / 1e-5)];
}

/** 解く途中の方程式。行 k が節点 k + 1 で、最後の列が右辺 */
class Matrix {
  readonly m: number[][];
  constructor(private readonly n: number) {
    this.m = Array.from({ length: n }, (_, k) => {
      const row = new Array<number>(n + 1).fill(0);
      row[k] = LEAK;
      return row;
    });
  }
  g(a: number, b: number, g: number): void {
    if (a && b) this.m[a - 1][b - 1] += g;
  }
  /** 節点 a から流れ出す電流 */
  out(a: number, i: number): void {
    if (a) this.m[a - 1][this.n] -= i;
  }
  /** a と b の間のコンダクタンス g と、a から b への電流 i */
  two(a: number, b: number, g: number, i: number): void {
    this.g(a, a, g);
    this.g(b, b, g);
    this.g(a, b, -g);
    this.g(b, a, -g);
    this.out(a, i);
    this.out(b, -i);
  }
}

const ZERO: Flow = { ic: 0, ib: 0, fwd: 0, rev: 0 };
export class Net {
  t = 0;
  /** 節点の電圧 [V] */
  x: number[];
  /** 部品ごとの電流 [A] と、トランジスタの電流 */
  i: number[];
  q: Flow[];
  /** コンデンサの容量に掛ける倍率。小さくすると、落ち着いた状態に早く近づく */
  rush = 1;
  /** 接合の、前に使った電圧 */
  private j: [number, number][];
  private readonly n: number;
  /** nodes は基準を除く節点の数。トランジスタごとに、コレクタの直列の抵抗の内側の節点を後ろへ足す */
  constructor(
    readonly els: readonly El[],
    private readonly nodes: number,
  ) {
    this.n = nodes + els.filter((e) => e.t === 'q').length;
    this.x = new Array(this.n + 1).fill(0);
    this.i = els.map(() => 0);
    this.q = els.map(() => ZERO);
    this.j = els.map(() => [0, 0]);
  }
  /** dt [s] 進める。収まらなければ、刻みを 1/4 にして解き直す */
  step(dt: number, deep = 0): void {
    const { t, x, j } = this;
    this.x = [...x];
    this.j = j.map((q) => [...q]);
    if (this.solve(dt) || deep > 6) return;
    this.t = t;
    this.x = x;
    this.j = j;
    for (let k = 0; k < 4; k++) this.step(dt / 4, deep + 1);
  }
  private solve(dt: number): boolean {
    this.t += dt;
    const { els } = this,
      x0 = [...this.x];
    let done = false;
    for (let it = 0; it < 80 && !done; it++) {
      const m = new Matrix(this.n);
      let inner = this.nodes,
        /* 接合の電圧を抑えた間は、まだ収まっていない */
        held = false;
      els.forEach((e, k) => {
        if (e.t === 'q') held = this.bjt(m, e, k, ++inner) || held;
        else held = this.two(m, e, k, dt, x0) || held;
      });
      let most = 0;
      solve(m.m).forEach((v, k) => {
        most = Math.max(most, Math.abs(v - this.x[k + 1]));
        this.x[k + 1] = v;
      });
      done = it > 0 && most < 1e-7 && !held;
    }
    els.forEach((e, k) => {
      if (e.t === 'q' || e.t === 'd') return;
      const u = this.x[e.a] - this.x[e.b];
      if (e.t === 'r') this.i[k] = u / num(e.r);
      else if (e.t === 'v') this.i[k] = (u - e.v(this.t)) / e.rs;
      else this.i[k] = ((this.rush * num(e.c)) / dt) * (u - (x0[e.a] - x0[e.b]));
    });
    return done;
  }
  /** 端子が 2 つの部品を方程式に足す。接合の電圧を抑えたら true */
  private two(m: Matrix, e: Two, k: number, dt: number, x0: readonly number[]): boolean {
    const { a, b } = e;
    if (e.t === 'r') m.two(a, b, 1 / num(e.r), 0);
    else if (e.t === 'v') m.two(a, b, 1 / e.rs, -e.v(this.t) / e.rs);
    else if (e.t === 'c') {
      const g = (this.rush * num(e.c)) / dt;
      m.two(a, b, g, -g * (x0[a] - x0[b]));
    } else {
      const v = this.x[a] - this.x[b],
        u = limit(v, this.j[k][0], e.nv, e.is),
        [i, g] = led(e, u);
      this.j[k][0] = u;
      this.i[k] = i;
      m.two(a, b, g, i - g * u);
      return Math.abs(u - v) > 1e-6;
    }
    return false;
  }
  /** トランジスタを方程式に足す。ci はコレクタの直列の抵抗の内側の節点 */
  private bjt(m: Matrix, e: Bjt, k: number, ci: number): boolean {
    const pol = e.pol(),
      s = pol === 'npn' ? 1 : -1,
      w = e.w?.() ?? 1,
      be = s * (this.x[e.b] - this.x[e.e]),
      bc = s * (this.x[e.b] - this.x[ci]),
      vbe = limit(be, this.j[k][0], VT, IS),
      vbc = limit(bc, this.j[k][1], VT, IS),
      f = bjt(pol, vbe, vbc, w),
      fe = bjt(pol, vbe + DV, vbc, w),
      fc = bjt(pol, vbe, vbc + DV, w),
      /* 電流 i の、電圧 vbe・vbc に対する傾き */
      slope = (i: (q: Flow) => number): [number, number, number] => [i(f), (i(fe) - i(f)) / DV, (i(fc) - i(f)) / DV],
      /* 節点 a から部品へ流れ込む電流を、今の電圧のまわりの直線で足す */
      put = (a: number, sg: 1 | -1, [i, p, q]: readonly [number, number, number]): void => {
        m.g(a, e.b, sg * (p + q));
        m.g(a, e.e, -sg * p);
        m.g(a, ci, -sg * q);
        m.out(a, sg * s * (i - p * vbe - q * vbc));
      };
    this.j[k] = [vbe, vbc];
    this.q[k] = f;
    m.two(e.c, ci, 1 / RC[pol], 0);
    put(
      ci,
      1,
      slope((q) => q.ic),
    );
    put(
      e.b,
      1,
      slope((q) => q.ib),
    );
    put(
      e.e,
      -1,
      slope((q) => q.ic + q.ib),
    );
    return Math.abs(be - vbe) + Math.abs(bc - vbc) > 1e-6;
  }
}
