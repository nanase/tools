/** 点をのせる閉じた曲線。中心から見た角度を N 等分し、向きごとの中心からの距離で表す */

export const N = 1440;
const TAU = 2 * Math.PI,
  /** 隣り合う向きの間の角度の正弦 */
  STEP_SIN = Math.sin(TAU / N);
export const COS = Float64Array.from({ length: N }, (_, i) => Math.cos((i / N) * TAU));
export const SIN = Float64Array.from({ length: N }, (_, i) => Math.sin((i / N) * TAU));

/** 指数がこの値以上なら正方形とみなす */
export const P_INF = 40;

/** |x|ᵖ + |y|ᵖ = 1 の曲線（p = 1 がひし形、2 が円、P_INF が正方形） */
export function superellipse(p: number): Float64Array {
  return Float64Array.from(COS, (c, i) => {
    const a = Math.abs(c),
      b = Math.abs(SIN[i]),
      m = Math.max(a, b);
    /* 大きいほうで割っておき、指数が大きくても桁があふれないようにする */
    return p >= P_INF ? 1 / m : 1 / (m * ((a / m) ** p + (b / m) ** p) ** (1 / p));
  });
}

/** 中心から見た扇形の面積の累計を、全体を 1 として out（長さ N + 1）に入れる */
export function sweep(rho: ArrayLike<number>, out: Float64Array): void {
  out[0] = 0;
  for (let i = 0; i < N; i++) out[i + 1] = out[i] + rho[i] * rho[(i + 1) % N] * STEP_SIN;
  const all = out[N];
  for (let i = 1; i <= N; i++) out[i] /= all;
}

/** 曲線の上の点と、その点がのる辺の番号 */
export type OnCurve = readonly [x: number, y: number, side: number];

/**
 * 扇形の面積の割合が v（0〜1）になる所の、曲線の上の点。
 * v を小さい順に回すときは、前の点の辺の番号を from に渡すと、そこから探す
 */
export function onCurve(rho: ArrayLike<number>, swept: ArrayLike<number>, v: number, from = 0): OnCurve {
  let i = from;
  if (from) while (i < N - 1 && swept[i + 1] <= v) i++;
  else {
    let hi = N - 1;
    while (i < hi) {
      const m = (i + hi + 1) >> 1;
      if (swept[m] <= v) i = m;
      else hi = m - 1;
    }
  }
  const f = (v - swept[i]) / (swept[i + 1] - swept[i] || 1),
    j = (i + 1) % N,
    x = rho[i] * COS[i],
    y = rho[i] * SIN[i];
  return [x + (rho[j] * COS[j] - x) * f, y + (rho[j] * SIN[j] - y) * f, i];
}

/** 曲げられる範囲（元の曲線の 1 を基準にした、中心からの距離） */
const NEAR = 0.12,
  FAR = 2.4;
/** 引いた所のまわりで一緒に動く幅。前後にこの数の向きまで動き、WIDTH 離れると 1/e に弱まる */
const REACH = 70,
  WIDTH = 26;

/** 図を引いて曲線を曲げる。前の点から今の点までの角度を順にたどり、引いた距離へ寄せる */
export class Sculpt {
  private last: { angle: number; dist: number } | null = null;

  end(): void {
    this.last = null;
  }

  move(rho: Float64Array, x: number, y: number): void {
    const to = { angle: Math.atan2(y, x), dist: Math.min(FAR, Math.max(NEAR, Math.hypot(x, y))) },
      from = this.last ?? to;
    let turn = to.angle - from.angle;
    turn -= TAU * Math.round(turn / TAU);
    const steps = Math.max(1, Math.ceil(Math.abs(turn) / 0.03));
    for (let s = 1; s <= steps; s++) {
      const at = Math.round(((from.angle + (turn * s) / steps) / TAU) * N),
        dist = from.dist + ((to.dist - from.dist) * s) / steps;
      for (let k = -REACH; k <= REACH; k++) {
        const i = (((at + k) % N) + N) % N;
        rho[i] += (dist - rho[i]) * Math.exp(-((k / WIDTH) ** 2));
      }
    }
    this.last = to;
  }
}
