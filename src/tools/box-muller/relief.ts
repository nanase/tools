/** 点の出やすさを高さにした山。半径の段ごとに曲線を広げて積み、三角形の網にする */
import { COS, N, SIN } from './curve';
import type { Radius } from './radius';

/** 半径の段の数と、1 周の分け方。最後の段の外に、床へ下ろす縁を足す */
const STEPS = 72,
  ROWS = STEPS + 2,
  SIDES = 288,
  STRIDE = N / SIDES;
/** 頂点 1 つの数: 位置 3・傾き 2・外側にある点の割合・高さの割合 */
const VERTEX = 7;
/** 正規分布の山の高さ */
const BASE = 1.02;
/** この半径より遠くまで広がる分布は、ここで切る */
const REACH = 11;
const bounded = (r: Radius): boolean => r.end < 9;

/** 高さ 1 とみなす値。縁が高い分布では、縁の少し内側の高さにする */
export const crest = (r: Radius): number =>
  Math.max(r.height(0), bounded(r) ? Math.min(2, r.height(r.end * 0.965)) : 0);

/** 山の高さ（正規分布の山を 1 とする）。平らな山は低くして、後ろの分布を隠さない */
export function peak(radius: Radius, rho: ArrayLike<number>): number {
  let area = 0;
  for (let i = 0; i < N; i++) area += (rho[i] ** 2 * Math.PI) / N;
  /** 頂上の本当の密度。正規分布の頂上を 1 とする */
  const v = radius.edge ? 0.25 : (radius.within(1e-4) / 1e-8 / area) * crest(radius) * 2 * Math.PI,
    flat = radius.edge ? 0 : Math.min(1, radius.height(radius.from(0.02) / 2) / radius.height(0));
  return Math.min(1.35 - 0.88 * flat, v < 1 ? Math.max(0.12, v ** 1.5) : (1.35 * v) / (v + 0.35));
}

export class Relief {
  /** 山の頂上の、図の中での高さ */
  top = BASE;
  readonly mesh = new Float32Array(ROWS * (SIDES + 1) * VERTEX);
  /** 段ごとの半径・高さの割合・外側にある点の割合。to が目標 */
  private readonly now = [0, 1, 2].map(() => new Float64Array(ROWS));
  private readonly to = [0, 1, 2].map(() => new Float64Array(ROWS));
  private topTo = BASE;
  private crest = 1;
  private radius!: Radius;

  /** 頂点の並べ方（三角形の番号） */
  static faces(): Uint32Array {
    const out = new Uint32Array((ROWS - 1) * SIDES * 6);
    let q = 0;
    for (let i = 0; i < ROWS - 1; i++)
      for (let j = 0; j < SIDES; j++) {
        const a = i * (SIDES + 1) + j,
          b = a + SIDES + 1;
        out.set([a, b, a + 1, a + 1, b, b + 1], q);
        q += 6;
      }
    return out;
  }

  aim(radius: Radius, rho: ArrayLike<number>): void {
    const [r, h, o] = this.to;
    this.radius = radius;
    this.crest = crest(radius);
    this.topTo = BASE * peak(radius, rho);
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      if (radius.edge) {
        /* 曲線の上だけの分布は、薄い壁にする */
        r[i] = radius.end * (0.985 + 0.015 * t);
        o[i] = 0.5;
      } else {
        r[i] = bounded(radius) ? radius.end * (1 - (1 - t) ** 1.6) : REACH * t ** 2;
        o[i] = 1 - radius.within(r[i]);
      }
      h[i] = this.share(r[i]);
    }
    r[STEPS + 1] = r[STEPS];
    o[STEPS + 1] = o[STEPS];
    h[STEPS + 1] = 0;
    if (radius.edge) h[0] = 0;
  }

  /** 頂上を 1 とした、半径 r の所の高さ */
  private share(r: number): number {
    if (this.radius.edge) return 1;
    return r > this.radius.end ? 0 : Math.min(1, this.radius.height(r) / this.crest);
  }
  /** 半径 r の所の、図の中での高さ */
  heightAt(r: number): number {
    return this.share(r) * this.top;
  }

  /** 目標へ k の割合だけ近づける */
  approach(k: number): void {
    this.now.forEach((a, n) => {
      const to = this.to[n];
      for (let i = 0; i < ROWS; i++) a[i] += (to[i] - a[i]) * k;
    });
    this.top += (this.topTo - this.top) * k;
  }

  /** 今の曲線 rho と図の範囲 lim で、網を作り直す */
  build(rho: ArrayLike<number>, lim: number): void {
    const [r, h, o] = this.now,
      m = this.mesh;
    let q = 0;
    for (let i = 0; i < ROWS; i++) {
      const a = Math.max(0, i - 1),
        b = Math.min(STEPS, i + 1),
        slope = this.radius.edge ? (i < STEPS / 2 ? 6 : -6) : ((h[b] - h[a]) * this.top * lim) / (r[b] - r[a] || 1e-5);
      for (let j = 0; j <= SIDES; j++) {
        const n = (j * STRIDE) % N,
          d = rho[n],
          /* 曲線の傾き dρ/dθ を ρ で割った値 */
          turn = ((rho[(n + STRIDE) % N] - rho[(n - STRIDE + N) % N]) * SIDES) / (4 * Math.PI * d),
          c = COS[n],
          s = SIN[n];
        m[q++] = (d * c * r[i]) / lim;
        m[q++] = (d * s * r[i]) / lim;
        m[q++] = h[i] * this.top;
        m[q++] = (-slope * (c + turn * s)) / d;
        m[q++] = (-slope * (s - turn * c)) / d;
        m[q++] = o[i];
        m[q++] = h[i];
      }
    }
  }
}
