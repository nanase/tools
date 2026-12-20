/**
 * 濃淡・等高線・粒子のための、絵の各点の電界強度 [dBµV/m] の表。受信点と同じ式（Reception）で求める。
 * まず粗い格子で作り、落ち着いたら細かい格子を少しずつ作って差し替える。飛行機で反射した分は、動くので別に求めて足す
 */
import { clamp } from '@lib/num/clamp';
import type { Geometry } from './geometry';
import type { Field, Reception } from './reception';

/** 格子の間隔 [px] */
const COARSE = 12,
  FINE = 6;
/** 条件が変わってから、細かい格子を作り始めるまで [ms] */
const SETTLE_MS = 160;
/** 1 コマで使う時間の目安 [ms] */
const FINE_BUDGET = 6,
  PLANE_BUDGET = 3;
/** 飛行機の分を求め直す間隔 [ms] */
const PLANE_MS = 350;

/** 電界強度を電力で足す */
const sumPower = (es: readonly number[]): number => {
  let s = 0;
  for (const E of es) s += 10 ** (E / 10);
  return 10 * Math.log10(s + 1e-9);
};

/** 格子の表。v は左上から横に w 個ずつ、h 行 */
export interface Grid {
  step: number;
  w: number;
  h: number;
}
const gridOf = (g: Geometry, step: number): Grid => ({
  step,
  w: Math.ceil(g.w / step) + 2,
  h: Math.ceil(g.ground / step) + 2,
});

/** 格子の間を直線でつないだ、絵の点 (x, y) の値 */
export function sample(v: Float32Array, { step, w, h }: Grid, x: number, y: number): number {
  const fx = clamp(x / step, 0, w - 1.001),
    fy = clamp(y / step, 0, h - 1.001),
    k = Math.floor(fx),
    j = Math.floor(fy),
    u = fx - k,
    i = j * w + k,
    top = v[i] + (v[i + 1] - v[i]) * u,
    bottom = v[i + w] + (v[i + w + 1] - v[i + w]) * u;
  return top + (bottom - top) * (fy - j);
}

/** 1 行ずつ作る途中の表 */
interface Job extends Grid {
  a: Float32Array;
  b: Float32Array | null;
  row: number;
}

export class FieldMap {
  grid: Grid = { step: COARSE, w: 0, h: 0 };
  /** A 局（飛行機で反射した分を含む）と B 局の電界強度 */
  a: Float32Array = new Float32Array(0);
  b: Float32Array | null = null;

  /** 飛行機の分を足す前の A 局 */
  private still: Float32Array = new Float32Array(0);
  private key = '';
  private job: Job | null = null;
  private fineAt = 0;
  private plane: { grid: Grid; v: Float32Array } | null = null;
  private planeKey = '';
  private planeAt = 0;
  private planeJob: (Job & { x: number; top: number; from: Field }) | null = null;

  /** 次の step で作り直す */
  reset(): void {
    this.key = '';
  }

  /** 1 コマ分進める。表が変わったら true */
  step(now: number, r: Reception, g: Geometry): boolean {
    const { tx, tx2, rx } = r.s,
      key = [tx.x, tx.h, tx.erp, tx2.on && [tx2.x, tx2.h, tx2.erp], rx.h, g.terrain.def.name, g.w, g.h].join();
    let changed = false;
    if (key !== this.key) {
      const m = this.begin(r, g, COARSE);
      while (m.row < m.h) this.fillRow(m, r, g);
      this.key = key;
      this.job = this.begin(r, g, FINE);
      this.fineAt = now + SETTLE_MS;
      this.put(m);
      changed = true;
    } else if (this.job && now > this.fineAt) {
      const m = this.job,
        t0 = performance.now();
      while (m.row < m.h && performance.now() - t0 < FINE_BUDGET) this.fillRow(m, r, g);
      if (m.row >= m.h) {
        this.job = null;
        this.put(m);
        changed = true;
      }
    }
    return this.stepPlane(now, key, r, g) || changed;
  }

  private begin(r: Reception, g: Geometry, step: number): Job {
    const grid = gridOf(g, step),
      make = () => new Float32Array(grid.w * grid.h);
    return { ...grid, a: make(), b: r.s.tx2.on ? make() : null, row: 0 };
  }

  private fillRow(m: Job, r: Reception, g: Geometry): void {
    const y = m.row * m.step;
    for (let k = 0, i = m.row * m.w; k < m.w; k++, i++) {
      const x = clamp(g.kmAt(k * m.step), 0, g.km),
        o = r.at(x, g.altitude(x, y, r.s.rx.h));
      m.a[i] = sumPower(o.rays.map((p) => p.E));
      if (m.b && o.b) m.b[i] = o.b.E;
    }
    m.row++;
  }

  private put(m: Job): void {
    this.grid = { step: m.step, w: m.w, h: m.h };
    this.still = m.a;
    this.b = m.b;
    this.mix();
  }

  private stepPlane(now: number, key: string, r: Reception, g: Geometry): boolean {
    const { plane } = r.s;
    if (!plane.on) {
      this.planeJob = null;
      this.planeKey = '';
      if (!this.plane) return false;
      this.plane = null;
      this.mix();
      return true;
    }
    const want = key + plane.x.toFixed(2);
    if (!this.planeJob && want !== this.planeKey && now > this.planeAt) {
      const grid = gridOf(g, COARSE),
        top = g.terrain.planeHeight(plane.x);
      this.planeKey = want;
      this.planeAt = now + PLANE_MS;
      this.planeJob = {
        ...grid,
        a: new Float32Array(grid.w * grid.h),
        b: null,
        row: 0,
        x: plane.x,
        top,
        from: r.field(r.mast(r.s.tx), plane.x, top),
      };
    }
    const m = this.planeJob;
    if (!m) return false;
    const t0 = performance.now();
    while (m.row < m.h && performance.now() - t0 < PLANE_BUDGET) {
      const y = m.row * m.step;
      for (let k = 0; k < m.w; k++) {
        const x = clamp(g.kmAt(k * m.step), 0, g.km);
        m.a[m.row * m.w + k] = r.planeField(m.from, m.x, m.top, x, g.altitude(x, y, r.s.rx.h));
      }
      m.row++;
    }
    if (m.row < m.h) return false;
    this.planeJob = null;
    this.plane = { grid: { step: m.step, w: m.w, h: m.h }, v: m.a };
    this.mix();
    return true;
  }

  /** 飛行機の分を足した表を作る */
  private mix(): void {
    const { plane, still, grid } = this;
    if (!plane) {
      this.a = still;
      return;
    }
    const out = new Float32Array(still.length);
    for (let j = 0, i = 0; j < grid.h; j++)
      for (let k = 0; k < grid.w; k++, i++)
        out[i] =
          10 *
          Math.log10(10 ** (still[i] / 10) + 10 ** (sample(plane.v, plane.grid, k * grid.step, j * grid.step) / 10));
    this.a = out;
  }

  /** 絵の点 (x, y) の A 局の電界強度 */
  atA(x: number, y: number): number {
    return sample(this.a, this.grid, x, y);
  }
  /** 絵の点 (x, y) の B 局の電界強度。B 局がなければ −∞ の代わりの小さい値 */
  atB(x: number, y: number): number {
    return this.b ? sample(this.b, this.grid, x, y) : -99;
  }
}
