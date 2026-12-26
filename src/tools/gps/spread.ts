/**
 * 場所の候補の粒。受信した衛星が増えるほど、候補は 空間 → 面 → 線 → 点 と絞られる。
 * 状態は（右・上・手前・時計の誤差 [m]）の 4 つ。広い初めの分布を、測った擬似距離で条件付けた分布から粒を引く
 */
import type { V3 } from './orbit';

/** 初めの候補の広がり [m] と、時計の誤差の広がり [m]。時計は何も分からないとみなせる大きさにする */
const WIDE = [30, 13, 30, 4000];
/** 擬似距離の誤差 [m] */
const NOISE = 1.9;

function invert(m: number[][]): number[][] {
  const n = m.length,
    a = m.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    const k = a[c][c];
    for (let j = 0; j < 2 * n; j++) a[c][j] /= k;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c];
      if (f) for (let j = 0; j < 2 * n; j++) a[r][j] -= f * a[c][j];
    }
  }
  return a.map((r) => r.slice(n));
}

export class Spread {
  readonly n: number;
  /** いまの位置（右・上・手前） */
  readonly now: Float32Array;
  private readonly goal: Float32Array;
  private readonly seed: Float64Array;
  private readonly eps: Float64Array;
  /** 水平のずれ [m]。4 機に足りなければ null */
  error: number | null = null;

  constructor(n: number, seed = 7) {
    this.n = n;
    this.now = new Float32Array(n * 3);
    this.goal = new Float32Array(n * 3);
    this.seed = new Float64Array(n * 4);
    this.eps = new Float64Array(n * 32);
    let a = seed;
    const u = (): number => {
        a = (Math.imul(a, 48271) >>> 0) % 2147483647 || 1;
        return a / 2147483647;
      },
      g = (): number => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u());
    for (let k = 0; k < n; k++) for (let j = 0; j < 4; j++) this.seed[k * 4 + j] = g() * WIDE[j];
    for (let k = 0; k < this.eps.length; k++) this.eps[k] = g() * NOISE;
    this.aim([]);
    this.now.set(this.goal);
  }
  /** 受信した衛星の番号と向きから、粒の行き先を決める */
  aim(q: readonly { i: number; dir: V3 }[]): void {
    const H = q.map(({ dir: d }) => [-d[0], -d[1], -d[2], 1]),
      P = WIDE.map((w) => w * w),
      S = H.map((a, i) =>
        H.map((b, j) => a.reduce((s, v, k) => s + v * P[k] * b[k], 0) + (i === j ? NOISE * NOISE : 0)),
      ),
      I = q.length ? invert(S) : [],
      K = P.map((p, k) => q.map((_, j) => H.reduce((s, h, i) => s + p * h[k] * I[i][j], 0)));
    for (let n = 0; n < this.n; n++) {
      const x = [0, 1, 2, 3].map((j) => this.seed[n * 4 + j]),
        y = q.map((s, i) => this.eps[n * 32 + s.i] - H[i].reduce((t, v, k) => t + v * x[k], 0));
      for (let j = 0; j < 3; j++) this.goal[n * 3 + j] = x[j] + K[j].reduce((t, v, i) => t + v * y[i], 0);
    }
    const left = (j: number): number => P[j] - K[j].reduce((t, v, i) => t + v * H[i][j] * P[j], 0);
    this.error = q.length > 3 ? Math.sqrt(Math.max(0, left(0) + left(2))) : null;
  }
  step(dt: number, tau = 0.5): void {
    const k = 1 - Math.exp(-dt / tau);
    for (let i = 0; i < this.now.length; i++) this.now[i] += (this.goal[i] - this.now[i]) * k;
  }
  snap(): void {
    this.now.set(this.goal);
  }
}
