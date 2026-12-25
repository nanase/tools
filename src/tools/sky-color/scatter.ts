/**
 * 大気の中の散乱（DOM に依存しない）。式は shader.ts と同じ。
 * - 1 回目の散乱は視線に沿って足す。ちりの前方への強い散乱は、進み続ける光とみなして減り方を弱める（デルタ法と TMS 補正）
 * - 2 回目より後は、向きによらない光とみなし、高さごとの明るさを連立方程式で解く
 */
import { column, type Opt, o3d, phaseM, phaseR, reach, straight, trans } from './air';
import { N, type Spec, spec } from './spectrum';

/* ---- 2 回目より後の散乱。u は太陽の高さ、v は高さ ---- */
export const MU = 32,
  MV = 16;
/** 太陽の高さの余弦 ↔ 表の位置。地平線の近くを細かくとる */
export const msU = (mu: number): number => 0.5 + 0.5 * Math.sign(mu) * Math.sqrt(Math.min(1, Math.abs(mu)));
const msMu = (u: number): number => {
  const s = 2 * u - 1;
  return Math.sign(s) * s * s;
};
const msV = (h: number, top: number): number => Math.sqrt(Math.min(1, Math.max(0, h / top))) * (MV - 1);
const DIRS = (() => {
  const d: [number, number, number][] = [],
    n = 40;
  for (let i = 0; i < n; i++) {
    const z = 1 - (2 * i + 1) / n,
      s = Math.sqrt(1 - z * z),
      p = i * 2.399963;
    d.push([s * Math.cos(p), s * Math.sin(p), z]);
  }
  return d;
})();
export type Multi = Float32Array;
/** 高さごとの、まわりから届く光の平均（1 回散乱した光と地面の照り返しから始め、何度も散乱した後の値） */
export const multi = (o: Opt): Multi => solve(o).ms;
/** up は、大気の外の全体が同じ明るさ 1 で光るときの、まわりから届く光の平均（まっすぐ届く分も入る）。夜の光に使う */
export function solve(o: Opt): { ms: Multi; up: Multi } {
  const { c } = o,
    out = new Float32Array(N * MU * MV),
    up = new Float32Array(N * MV),
    n = 14,
    iso = 1 / (4 * Math.PI),
    D = DIRS.length,
    M = MV + 1,
    /* K[i][v][w]: 高さ w の光が高さ v に届く割合。最後の行と列は地面 */
    K = Array.from({ length: N }, () => new Float64Array(M * M)),
    J = new Float64Array(N * MU * M),
    /* S[i][v]: 大気の外からまっすぐ届く分 */
    S0 = new Float64Array(N * M),
    T = new Float64Array(N),
    mus = Array.from({ length: MU }, (_, u) => msMu(u / (MU - 1))),
    sin = mus.map((m) => Math.sqrt(1 - m * m)),
    sc = new Float64Array(4);
  for (let v = 0; v < M; v++) {
    const gr = v === MV,
      h = gr ? 0 : c.top * (v / (MV - 1)) ** 2,
      r = c.R + Math.max(0.001, h);
    for (const [dx, , dz] of DIRS) {
      if (gr && dz <= 0) continue;
      /* 地面は受ける光の量（余弦を掛けた積分）、空中は平均 */
      const wt = gr ? (4 * Math.PI * dz) / D : 1 / D,
        { d, ground } = reach(c, r, dz);
      T.fill(1);
      let s0 = 0;
      for (let k = 0; k < n; k++) {
        const s1 = d * ((k + 1) / n) ** 2,
          s = (s0 + s1) / 2,
          ds = s1 - s0;
        s0 = s1;
        const rr = Math.sqrt(r * r + s * s + 2 * r * dz * s),
          hh = Math.max(0, rr - c.R),
          dr = Math.exp(-hh / c.hr) / c.hr,
          dm = Math.exp(-hh / c.hm) / c.hm,
          od = o3d(hh),
          y = msV(hh, c.top),
          b = Math.min(MV - 2, Math.floor(y)),
          g = y - b,
          q = new Float64Array(N);
        for (let i = 0; i < N; i++) {
          const S = o.r[i] * dr + o.mq[i] * dm,
            X = o.r[i] * dr + o.mx[i] * dm + o.o[i] * od,
            e = Math.exp(-X * ds);
          q[i] = X > 1e-12 ? ((1 - e) / X) * T[i] * S * wt : 0;
          T[i] *= e;
          K[i][v * M + b] += q[i] * (1 - g);
          K[i][v * M + b + 1] += q[i] * g;
        }
        for (let u = 0; u < MU; u++) {
          if (!column(c, rr, (r * mus[u] + s * (dx * sin[u] + dz * mus[u])) / rr, sc)) continue;
          for (let i = 0; i < N; i++) J[N * (u * M + v) + i] += q[i] * iso * sc[3] * trans(o, sc, i);
        }
      }
      if (ground) for (let i = 0; i < N; i++) K[i][v * M + MV] += (T[i] * wt) / Math.PI;
      else for (let i = 0; i < N; i++) S0[N * v + i] += T[i] * wt;
    }
  }
  for (let i = 0; i < N; i++) {
    /* 地面: 出ていく光 = 反射率 ×（受ける光 + 太陽の直射） */
    const k = K[i],
      A = new Float64Array(M * M),
      /* 最後の列は、大気の外の全体が光るとき */
      Q = MU + 1,
      B = new Float64Array(M * Q);
    for (let w = 0; w < M; w++) k[MV * M + w] *= o.alb[i];
    for (let u = 0; u < MU; u++) {
      for (let v = 0; v < M; v++) B[v * Q + u] = J[N * (u * M + v) + i];
      const s = mus[u] > 0 ? column(c, c.R, mus[u], sc) : null;
      B[MV * Q + u] = o.alb[i] * (B[MV * Q + u] + (s ? mus[u] * sc[3] * trans(o, sc, i) : 0));
    }
    for (let v = 0; v < M; v++) B[v * Q + MU] = S0[N * v + i] * (v === MV ? o.alb[i] : 1);
    for (let v = 0; v < M; v++) for (let w = 0; w < M; w++) A[v * M + w] = (v === w ? 1 : 0) - k[v * M + w];
    for (let p = 0; p < M; p++)
      for (let v = p + 1; v < M; v++) {
        const f = A[v * M + p] / A[p * M + p];
        if (!f) continue;
        for (let w = p; w < M; w++) A[v * M + w] -= f * A[p * M + w];
        for (let u = 0; u < Q; u++) B[v * Q + u] -= f * B[p * Q + u];
      }
    for (let v = M - 1; v >= 0; v--)
      for (let u = 0; u < Q; u++) {
        let q = B[v * Q + u];
        for (let w = v + 1; w < M; w++) q -= A[v * M + w] * B[w * Q + u];
        B[v * Q + u] = q / A[v * M + v];
        if (v === MV) continue;
        if (u < MU) out[N * (v * MU + u) + i] = B[v * Q + u];
        else up[N * v + i] = B[v * Q + u];
      }
  }
  return { ms: out, up };
}
/** 表を読む。高さ h [km]・太陽の高さの余弦。桁の違う値の間をとるので、平方根で補間する（GPU の半精度でも夜の値を残せる） */
export function multiAt(ms: Multi, top: number, h: number, mu: number, i: number): number {
  const x = msU(mu) * (MU - 1),
    y = msV(h, top),
    a = Math.min(MU - 2, Math.floor(x)),
    b = Math.min(MV - 2, Math.floor(y)),
    f = x - a,
    g = y - b,
    q = N * (b * MU + a) + i;
  const r = (j: number): number => Math.sqrt(Math.max(0, ms[j]));
  return ((r(q) * (1 - f) + r(q + N) * f) * (1 - g) + (r(q + N * MU) * (1 - f) + r(q + N * MU + N) * f) * g) ** 2;
}
/** 夜の表を読む。高さ h [km] */
export function upAt(up: Multi, top: number, h: number, i: number): number {
  const y = msV(h, top),
    b = Math.min(MV - 2, Math.floor(y)),
    g = y - b;
  return (Math.sqrt(up[N * b + i]) * (1 - g) + Math.sqrt(up[N * (b + 1) + i]) * g) ** 2;
}

export interface Look {
  /** 空から届く光（太陽の光を 1 とした比、1/sr） */
  L: Spec;
  /** 視線の先まで通る割合 */
  T: Spec;
  ground: boolean;
  d: number;
}
/** 高さ h の点から、天頂角の余弦 vz・太陽との方位の余弦を含む向きを見る。sun は太陽の天頂角の余弦、nu は視線と太陽の余弦 */
export function look(o: Opt, ms: Multi, h: number, vz: number, sun: number, nu: number, n = 40): Look {
  const { c } = o,
    r = c.R + h,
    { d, ground } = reach(c, r, vz),
    L = new Float64Array(N),
    T = new Float64Array(N).fill(1),
    pr = phaseR(nu),
    pm = spec((_, i) => phaseM(o, i, nu));
  let s0 = 0;
  for (let k = 0; k < n; k++) {
    const s1 = d * ((k + 1) / n) ** 2,
      s = (s0 + s1) / 2,
      ds = s1 - s0;
    s0 = s1;
    const rr = Math.sqrt(r * r + s * s + 2 * r * vz * s),
      hh = Math.max(0, rr - c.R),
      dr = Math.exp(-hh / c.hr) / c.hr,
      dm = Math.exp(-hh / c.hm) / c.hm,
      od = o3d(hh),
      m = (r * sun + s * nu) / rr,
      sc = column(c, rr, m);
    for (let i = 0; i < N; i++) {
      const a = o.r[i] * dr,
        b = o.m[i] * o.w[i] * dm,
        X = a + o.mx[i] * dm + o.o[i] * od,
        e = Math.exp(-X * ds),
        q = X > 1e-12 ? ((1 - e) / X) * T[i] : ds * T[i];
      L[i] +=
        q *
        ((sc ? (a * pr + b * pm[i]) * sc[3] * trans(o, sc, i) : 0) + (a + o.mq[i] * dm) * multiAt(ms, c.top, hh, m, i));
      T[i] *= e;
    }
  }
  if (ground) {
    const m = (r * sun + d * nu) / c.R,
      sc = m > 0 ? column(c, c.R, m) : null;
    for (let i = 0; i < N; i++)
      L[i] +=
        T[i] * (o.alb[i] / Math.PI) * ((sc ? m * sc[3] * trans(o, sc, i) : 0) + Math.PI * multiAt(ms, c.top, 0, m, i));
  }
  return { L, T, ground, d };
}
/** 大気の外から来る夜の光。over は視線の先の光、mean は上の半球の平均 */
export function glow(o: Opt, up: Multi, h: number, vz: number, over: Spec, mean: Spec, n = 40): Spec {
  const { c } = o,
    r = c.R + h,
    { d, ground } = reach(c, r, vz),
    L = new Float64Array(N),
    T = new Float64Array(N).fill(1);
  let s0 = 0;
  for (let k = 0; k < n; k++) {
    const s1 = d * ((k + 1) / n) ** 2,
      s = (s0 + s1) / 2,
      ds = s1 - s0;
    s0 = s1;
    const hh = Math.max(0, Math.sqrt(r * r + s * s + 2 * r * vz * s) - c.R),
      dr = Math.exp(-hh / c.hr) / c.hr,
      dm = Math.exp(-hh / c.hm) / c.hm,
      od = o3d(hh);
    for (let i = 0; i < N; i++) {
      const X = o.r[i] * dr + o.mx[i] * dm + o.o[i] * od,
        e = Math.exp(-X * ds);
      if (X > 1e-12) L[i] += ((1 - e) / X) * T[i] * (o.r[i] * dr + o.mq[i] * dm) * upAt(up, c.top, hh, i) * mean[i];
      T[i] *= e;
    }
  }
  for (let i = 0; i < N; i++) L[i] += T[i] * (ground ? floorE(o, up, i) * (o.alb[i] / Math.PI) * mean[i] : over[i]);
  return L;
}
/** 大気の外の全体が明るさ 1 で光るときに、地面の受ける光。届く光の平均から、地面の照り返しの分を除く */
export const floorE = (o: Opt, up: Multi, i: number): number => (2 * Math.PI * up[i]) / (1 + o.alb[i]);
/** まっすぐ届く太陽の光（大気の外を 1 とした割合）と、通る空気の量。太陽が隠れているときは null */
export function direct(o: Opt, h: number, sun: number): { T: Spec; col: [number, number, number] } | null {
  const c = column(o.c, o.c.R + h, sun);
  if (!c) return null;
  const col: [number, number, number] = [c[0], c[1], c[2]];
  return { T: spec((_, i) => straight(o, col, i)), col };
}
/** 地面が空から受ける光（上の半球の積分） */
export function skyLight(o: Opt, ms: Multi, h: number, sun: number): Spec {
  const E = new Float64Array(N),
    ss = Math.sqrt(1 - sun * sun),
    n = 6;
  for (let i = 0; i < n; i++)
    for (let k = 0; k < n; k++) {
      const vz = (i + 0.5) / n,
        vs = Math.sqrt(1 - vz * vz),
        p = ((k + 0.5) / n) * Math.PI,
        { L } = look(o, ms, h, vz, sun, vz * sun + vs * ss * Math.cos(p), 16);
      for (let j = 0; j < N; j++) E[j] += (L[j] * vz * 2 * Math.PI) / (n * n);
    }
  return E;
}
