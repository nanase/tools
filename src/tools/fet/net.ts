/**
 * FET の入った小さな回路を、時間を刻んで解く。節点解析・後退オイラー法・ニュートン法で、節点 0 が基準。
 * 共通の lib/circuit/net.ts は FET とモータを扱わず、接合の電圧も抑えないので、このページで別に置く
 */
import { solve } from '@lib/circuit/net';
import { type Fet, ids, KIND, type Kind } from './mos';

type Num = number | (() => number);
/** LED とダイオード。電流は is・nv（n·VT）・直列の抵抗 rs で決まる */
export interface Junction {
  is: number;
  nv: number;
  rs: number;
}
/** 部品。電流は a から b への向きを正とする。FET の電流は m に入る */
export type El =
  | { t: 'r'; a: number; b: number; r: Num }
  | { t: 'v'; a: number; b: number; v: (t: number) => number; rs: Num }
  | { t: 'c'; a: number; b: number; c: Num }
  /** モータ: 巻線の抵抗とインダクタンス、回転で生じる電圧 */
  | { t: 'l'; a: number; b: number; l: number; r: number; e: () => number }
  | ({ t: 'd'; a: number; b: number } & Junction)
  | { t: 'm'; d: number; g: number; s: number; kind: Kind };
type Mos = Extract<El, { t: 'm' }>;
/** FET の、ドレインへ入る電流・寄生ダイオードの電流（ソースからドレイン）と、直列の抵抗の内側の電圧。電圧と電流は n チャネルの向き */
export interface Flow {
  id: number;
  bd: number;
  vgs: number;
  vds: number;
}
/** どこにもつながらない節点でも解けるように、基準へ足すごく小さな通り道 [S] */
const LEAK = 1e-14,
  /** 曲線の傾きを求める電圧の差 [V] */
  DV = 1e-6,
  /** ソースとドレインの間の寄生ダイオード */
  BODY: Junction = { is: 2e-13, nv: 0.025852, rs: 0.3 };
const num = (q: Num): number => (typeof q === 'number' ? q : q());
/** 接合の電圧が 1 回の計算で大きく動くと指数関数の値が跳ぶので、動きを対数に抑える */
function limit(v: number, old: number, nv: number, is: number): number {
  const crit = nv * Math.log(nv / (Math.SQRT2 * is));
  if (v <= crit || Math.abs(v - old) <= 2 * nv) return v;
  if (old <= 0) return nv * Math.log(Math.max(1.0001, v / nv));
  const a = 1 + (v - old) / nv;
  return a > 0 ? old + nv * Math.log(a) : crit;
}
/** 接合の電圧 u [V] での電流 [A] と、その傾き */
function diode({ is, nv, rs }: Junction, u: number): [number, number] {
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

const ZERO: Flow = { id: 0, bd: 0, vgs: 0, vds: 0 };
export class Net {
  t = 0;
  /** 節点の電圧 [V] */
  x: number[];
  /** 部品を a から b へ流れる電流 [A] */
  i: number[];
  /** FET の電流と電圧 */
  m: Flow[];
  /** コンデンサの容量に掛ける倍率。小さくすると、落ち着いた状態に早く近づく */
  rush = 1;
  /** 1 つ前の計算での、接合の電圧 [V] */
  private j: number[];
  /** 1 つ前の計算での、FET の電圧（vgs・vds） */
  private old: Record<number, [number, number]> = {};
  /** 節点と、FET ごとのソースの直列の抵抗の内側の節点の数 */
  private readonly n: number;
  constructor(
    readonly els: readonly El[],
    private readonly nodes: number,
  ) {
    this.n = nodes + els.filter((e) => e.t === 'm').length;
    this.x = new Array(this.n + 1).fill(0);
    this.i = els.map(() => 0);
    this.m = els.map(() => ZERO);
    this.j = els.map(() => 0);
  }
  /** dt [s] 進める。収まらなければ、刻みを 1/4 にして解き直す。最も細かい刻みでも収まらない所があれば false を返す */
  step(dt: number, deep = 0): boolean {
    const { t, x, j, i, old } = this;
    this.x = [...x];
    this.i = [...i];
    this.j = [...j];
    this.old = { ...old };
    if (this.solve(dt)) return true;
    if (deep > 6) return false;
    this.t = t;
    this.x = x;
    this.i = i;
    this.j = j;
    this.old = old;
    let ok = true;
    for (let k = 0; k < 4; k++) ok = this.step(dt / 4, deep + 1) && ok;
    return ok;
  }
  private solve(dt: number): boolean {
    this.t += dt;
    const { els } = this,
      x0 = [...this.x],
      i0 = [...this.i];
    let done = false;
    for (let it = 0; it < 90 && !done; it++) {
      const m = new Matrix(this.n);
      let k2 = this.nodes,
        held = false;
      els.forEach((e, k) => {
        if (e.t === 'm') held = this.mos(m, e, k, ++k2) || held;
        else if (e.t === 'r') m.two(e.a, e.b, 1 / num(e.r), 0);
        else if (e.t === 'v') m.two(e.a, e.b, 1 / num(e.rs), -e.v(this.t) / num(e.rs));
        else if (e.t === 'c') {
          const g = (this.rush * num(e.c)) / dt;
          m.two(e.a, e.b, g, -g * (x0[e.a] - x0[e.b]));
        } else if (e.t === 'l') {
          const g = 1 / (e.r + e.l / dt);
          m.two(e.a, e.b, g, g * ((e.l / dt) * i0[k] - e.e()));
        } else held = this.junction(m, e.a, e.b, e, k) || held;
      });
      let most = 0;
      solve(m.m).forEach((v, k) => {
        most = Math.max(most, Math.abs(v - this.x[k + 1]));
        this.x[k + 1] = v;
      });
      done = it > 0 && most < 1e-7 && !held;
    }
    els.forEach((e, k) => {
      if (e.t === 'd' || e.t === 'm') return;
      const u = this.x[e.a] - this.x[e.b];
      if (e.t === 'r') this.i[k] = u / num(e.r);
      else if (e.t === 'v') this.i[k] = (u - e.v(this.t)) / num(e.rs);
      else if (e.t === 'l') this.i[k] = (u - e.e() + (e.l / dt) * i0[k]) / (e.r + e.l / dt);
      else this.i[k] = ((this.rush * num(e.c)) / dt) * (u - (x0[e.a] - x0[e.b]));
    });
    return done;
  }
  /** 接合を方程式に足す。k が FET なら、その寄生ダイオード。電圧の動きを抑えたら true を返す */
  private junction(m: Matrix, a: number, b: number, q: Junction, k: number): boolean {
    const v = this.x[a] - this.x[b],
      u = limit(v, this.j[k], q.nv, q.is),
      [i, g] = diode(q, u);
    this.j[k] = u;
    if (this.els[k].t === 'm') this.m[k] = { ...this.m[k], bd: i };
    else this.i[k] = i;
    m.two(a, b, g, i - g * u);
    return Math.abs(u - v) > 1e-6;
  }
  /** FET を方程式に足す。si はソースの直列の抵抗の内側の節点 */
  private mos(m: Matrix, e: Mos, k: number, si: number): boolean {
    const f: Fet = KIND[e.kind],
      s = e.kind === 'p' ? -1 : 1,
      gs = s * (this.x[e.g] - this.x[si]),
      ds = s * (this.x[e.d] - this.x[si]),
      near = (v: number, n: 0 | 1): number => {
        const o = this.old[k]?.[n] ?? 0;
        return o + Math.max(-1, Math.min(1, v - o));
      },
      [vgs, vds] = [near(gs, 0), near(ds, 1)],
      i = ids(f, vgs, vds),
      gm = (ids(f, vgs + DV, vds) - i) / DV,
      gd = (ids(f, vgs, vds + DV) - i) / DV;
    this.old[k] = [vgs, vds];
    this.m[k] = { ...this.m[k], id: i, vgs, vds };
    for (const [a, q] of [
      [e.d, 1],
      [si, -1],
    ] as const) {
      m.g(a, e.g, q * gm);
      m.g(a, e.d, q * gd);
      m.g(a, si, -q * (gm + gd));
      m.out(a, q * s * (i - gm * vgs - gd * vds));
    }
    m.two(e.s, si, 1 / f.r, 0);
    const [p, n] = s > 0 ? [e.s, e.d] : [e.d, e.s],
      held = this.junction(m, p, n, BODY, k);
    return held || Math.abs(gs - vgs) + Math.abs(ds - vds) > 1e-6;
  }
}
