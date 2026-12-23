/** 一様乱数から作る点と、その分布。条件を変えると、点と分布を新しい条件へなめらかに移す */
import { mulberry32 } from '@lib/num/rng';
import { N, onCurve, sweep } from './curve';
import { BINS, density } from './density';
import type { Radius } from './radius';

export const COUNT = 6000;
const SEED = 20261223;
/** 新しい条件へ近づく速さ [1/s] */
export const PACE = 8;

export class Sim {
  readonly x = new Float64Array(COUNT);
  readonly y = new Float64Array(COUNT);
  /** 点ごとの半径（曲線を何倍に広げた所か） */
  readonly r = new Float64Array(COUNT);
  /** 点が生まれる順番 */
  readonly rank = new Uint16Array(COUNT);
  /** 今の曲線と、扇形の面積の累計 */
  readonly rho = new Float64Array(N);
  readonly swept = new Float64Array(N + 1);
  /** 今の x と y の密度 */
  readonly dx = new Float64Array(BINS);
  readonly dy = new Float64Array(BINS);
  /** 図に出す範囲（−lim〜lim） */
  lim = 4;
  /** 遠い値の割合 */
  far = 0;
  radius!: Radius;
  /** 目標の曲線 */
  readonly rhoTo = new Float64Array(N);

  private readonly u1 = new Float64Array(COUNT);
  /** 小さい順に並べた U₂ */
  private readonly u2: Float64Array;
  private readonly rTo = new Float64Array(COUNT);
  private dxTo = this.dx;
  private dyTo = this.dy;
  private limTo = 4;
  /** 新しい条件までの残り（1 → 0） */
  private rest = 0;

  constructor() {
    const rnd = mulberry32(SEED);
    this.u2 = Float64Array.from({ length: COUNT }, rnd).sort();
    for (let i = 0; i < COUNT; i++) {
      this.u1[i] = 1 - rnd();
      this.rank[i] = i;
    }
    for (let i = COUNT - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [this.rank[i], this.rank[j]] = [this.rank[j], this.rank[i]];
    }
  }

  /** 条件を変える。snap なら途中を挟まずに移す */
  aim(rho: ArrayLike<number>, radius: Radius, snap: boolean): void {
    this.rhoTo.set(rho);
    if (radius !== this.radius) for (let i = 0; i < COUNT; i++) this.rTo[i] = radius.from(this.u1[i]);
    this.radius = radius;
    const x = density(rho, radius, 0);
    this.dxTo = x.d as typeof this.dx;
    /* x と y を入れ替えても同じ形なら、計算を省く */
    this.dyTo = this.even() ? this.dxTo : (density(rho, radius, 1).d as typeof this.dy);
    this.far = x.far;
    let size = 0;
    for (let i = 0; i < N; i += 8) size = Math.max(size, rho[i]);
    this.limTo = Math.min(6.5, Math.max(1.5, 1.35 * radius.from(0.02) * Math.min(size, 1.35) + 0.2));
    this.rest = snap ? 0 : 1;
    if (snap) this.approach(1);
  }

  private even(): boolean {
    const rho = this.rhoTo;
    for (let i = 0; i < N; i += 60) if (Math.abs(rho[(N / 4 - i + N) % N] - rho[i]) > 1e-9) return false;
    return true;
  }

  /** 目標へ k の割合だけ近づける */
  private approach(k: number): void {
    const go = (a: Float64Array, to: Float64Array): void => {
      for (let i = 0; i < a.length; i++) a[i] += (to[i] - a[i]) * k;
    };
    go(this.rho, this.rhoTo);
    go(this.r, this.rTo);
    go(this.dx, this.dxTo);
    go(this.dy, this.dyTo);
    this.lim += (this.limTo - this.lim) * k;
    sweep(this.rho, this.swept);
    let side = 0;
    for (let i = 0; i < COUNT; i++) {
      const p = onCurve(this.rho, this.swept, this.u2[i], side);
      side = p[2];
      this.x[i] = p[0] * this.r[i];
      this.y[i] = p[1] * this.r[i];
    }
  }

  /** dt 秒進める。まだ途中なら true */
  step(dt: number): boolean {
    if (!this.rest) return false;
    const k = 1 - Math.exp(-dt * PACE);
    this.rest *= 1 - k;
    if (this.rest < 0.002) this.rest = 0;
    this.approach(this.rest ? k : 1);
    return this.rest > 0;
  }

  /** 1 組の一様乱数から決まる点 */
  at(u1: number, u2: number): { x: number; y: number; r: number } {
    const p = onCurve(this.rho, this.swept, u2),
      r = this.radius.from(u1);
    return { x: p[0] * r, y: p[1] * r, r };
  }
}

/** ヒストグラム: count 番目までに生まれた点を −lim〜lim の bins 個の区間に数え、密度にする */
export function histogram(
  v: ArrayLike<number>,
  rank: ArrayLike<number>,
  count: number,
  lim: number,
  bins: number,
): Float64Array {
  const h = new Float64Array(bins),
    k = bins / (2 * lim);
  let n = 0;
  for (let i = 0; i < v.length; i++) {
    if (rank[i] >= count) continue;
    n++;
    const j = Math.floor((v[i] + lim) * k);
    if (j >= 0 && j < bins) h[j]++;
  }
  return n ? h.map((c) => (c / n) * k) : h;
}
