/** 小さな回路を、時間を刻んで解く。節点 0 を基準にした節点解析で、時間は後退オイラー法、曲線はニュートン法で解く */
import { current, type Kind } from './device';

type Num = number | (() => number);
/** 部品。電流は a から b への向きを正とする */
export type El =
  | { t: 'r'; a: number; b: number; r: Num }
  | { t: 'v'; a: number; b: number; v: (t: number) => number; rs: Num }
  | { t: 'd'; a: number; b: number; kind: () => Kind; dir: () => 1 | -1; lx?: () => number; has?: () => boolean }
  | { t: 'c'; a: number; b: number; c: Num }
  | { t: 'l'; a: number; b: number; l: number }
  | { t: 's'; a: number; b: number; on: () => boolean };

/** 開いた接点の間の空気が放電し始める電圧 [V]。空気中の放電に要る最小の電圧にした */
export const ARC = 327;
/** 閉じた接点・放電している接点の抵抗 [Ω]、曲線の傾きを求める電圧の差 [V] */
const CLOSED = 0.02,
  SPARK = 20,
  DV = 2e-4;
const num = (q: Num): number => (typeof q === 'number' ? q : q());

export class Net {
  t = 0;
  /** 節点の電圧 [V]。0 番は基準 */
  readonly x: number[];
  /** 部品ごとの電流 [A] */
  i: number[];
  /** n は基準を除く節点の数 */
  constructor(
    private readonly els: readonly El[],
    private readonly n: number,
  ) {
    this.x = new Array(n + 1).fill(0);
    this.i = els.map(() => 0);
  }
  /** 部品 k の両端の電圧 [V] */
  v(k: number): number {
    const { a, b } = this.els[k];
    return this.x[a] - this.x[b];
  }
  /** 部品 e に電圧 u が掛かるときの電流と、その傾き。u0・i0 は前の時刻の電圧と電流 */
  private flow(e: El, u: number, dt: number, u0: number, i0: number): [number, number] {
    switch (e.t) {
      case 'r':
        return [u / num(e.r), 1 / num(e.r)];
      case 'v':
        return [(u - e.v(this.t)) / num(e.rs), 1 / num(e.rs)];
      case 'c':
        return [(num(e.c) / dt) * (u - u0), num(e.c) / dt];
      case 'l':
        return [i0 + (dt / e.l) * u, dt / e.l];
      case 's': {
        if (e.on()) return [u / CLOSED, 1 / CLOSED];
        const over = Math.abs(u) - ARC;
        return over > 0 ? [(Math.sign(u) * over) / SPARK, 1 / SPARK] : [0, 0];
      }
      case 'd': {
        if (e.has && !e.has()) return [0, 0];
        const s = e.dir(),
          at = (q: number) => s * current(e.kind(), s * q, e.lx?.() ?? 0),
          i = at(u);
        return [i, Math.max(0, (at(u + DV) - i) / DV)];
      }
    }
  }
  /** dt [s] 進める */
  step(dt: number): void {
    this.t += dt;
    const { els, n, x } = this,
      u0 = els.map((_, k) => this.v(k)),
      i0 = this.i,
      flow = (e: El, k: number) => this.flow(e, x[e.a] - x[e.b], dt, u0[k], i0[k]);
    for (let it = 0; it < 120; it++) {
      /* どこにもつながらない節点でも解けるように、基準へごく小さな通り道を足す */
      const m = Array.from({ length: n }, (_, k) => {
        const row = new Array<number>(n + 1).fill(0);
        row[k] = 1e-9;
        row[n] = -1e-9 * x[k + 1];
        return row;
      });
      els.forEach((e, k) => {
        const [i, g] = flow(e, k),
          [a, b] = [e.a - 1, e.b - 1];
        if (a >= 0) {
          m[a][a] += g;
          m[a][n] -= i;
        }
        if (b >= 0) {
          m[b][b] += g;
          m[b][n] += i;
        }
        if (a >= 0 && b >= 0) {
          m[a][b] -= g;
          m[b][a] -= g;
        }
      });
      const dx = solve(m),
        /* 収まらないときは、1 回に動かす量を抑える */
        cap = it < 60 ? Number.POSITIVE_INFINITY : 0.5;
      let most = 0;
      dx.forEach((v, k) => {
        const d = Math.max(-cap, Math.min(cap, v));
        x[k + 1] += d;
        most = Math.max(most, Math.abs(d));
      });
      if (most < 1e-6) break;
    }
    this.i = els.map((e, k) => flow(e, k)[0]);
  }
}
/** 連立一次方程式を掃き出し法で解く。m の各行の最後の列が右辺で、m は書き換える */
function solve(m: number[][]): number[] {
  const n = m.length;
  for (let a = 0; a < n; a++) {
    let p = a;
    for (let b = a + 1; b < n; b++) if (Math.abs(m[b][a]) > Math.abs(m[p][a])) p = b;
    [m[a], m[p]] = [m[p], m[a]];
    for (let b = 0; b < n; b++) {
      if (a === b) continue;
      const q = m[b][a] / m[a][a];
      for (let j = a; j <= n; j++) m[b][j] -= q * m[a][j];
    }
  }
  return m.map((row, a) => row[n] / row[a]);
}
