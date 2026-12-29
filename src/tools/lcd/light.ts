/** 液晶の層を通る光。斜めの光は拡張ジョーンズ行列（層ごとに常光と異常光へ分ける）で計算する。表面の反射は入れない */
import { cmf, xyzToRgb } from '@lib/gfx/color';
import { CB5, type Cell, KIND, type Mode, N } from './cell';

export type V = readonly [number, number, number];
/** 向き x・y の振動 [xr, xi, yr, yi] を、進む向き k に直角な 2 本の軸で表したもの */
export type E4 = [number, number, number, number];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V): V => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** 見る向き。el は正面からの角度、az はどちら側か [rad]。中では屈折して浅くなる */
export function ray(el: number, az: number): { k: V; X: V; Y: V; cos: number } {
  const s = Math.sin(el) / 1.53;
  const c = Math.sqrt(1 - s * s);
  const k: V = [s * Math.cos(az), s * Math.sin(az), c];
  const Y = unit(cross(k, [1, 0, 0]));
  return { k, X: cross(Y, k), Y, cos: c };
}
export type Ray = ReturnType<typeof ray>;
/** 透過軸の向き a [rad] の偏光板が通す振動の向き（X・Y の成分） */
export function pass(r: Ray, a: number): [number, number] {
  const ab: V = [-Math.sin(a), Math.cos(a), 0];
  const t = unit(cross(ab, r.k));
  return [dot(t, r.X), dot(t, r.Y)];
}
/** 液晶の層を通す。e は変えない */
export function through(c: Cell, r: Ray, nm: number, e: E4): E4 {
  const { d } = c.k;
  let o: E4 = [...e];
  for (let i = 0; i < N; i++) {
    const n = c.at((i + 0.5) / N);
    const ca = dot(n, r.k);
    const p: V = [n[0] - ca * r.k[0], n[1] - ca * r.k[1], n[2] - ca * r.k[2]];
    const l = Math.hypot(...p);
    if (l > 1e-6) {
      const [x, y] = [dot(p, r.X) / l, dot(p, r.Y) / l];
      const ne = 1 / Math.sqrt((ca * ca) / CB5.no ** 2 + (1 - ca * ca) / CB5.ne ** 2);
      const g = ((2 * Math.PI) / (nm * 1e-9)) * (ne - CB5.no) * (d / N / r.cos);
      const [er, ei] = [o[0] * x + o[2] * y, o[1] * x + o[3] * y];
      const [vr, vi] = [-o[0] * y + o[2] * x, -o[1] * y + o[3] * x];
      const [cg, sg] = [Math.cos(g), Math.sin(g)];
      const [fr, fi] = [er * cg + ei * sg, ei * cg - er * sg];
      o = [fr * x - vr * y, fi * x - vi * y, fr * y + vr * x, fi * y + vi * x];
    }
  }
  return o;
}
/** 後ろと前の偏光板の透過軸 [rad] */
export const AXES: Record<Mode, [number, number]> = {
  tn: [0, Math.PI / 2],
  ips: [KIND.ips.p0, KIND.ips.p0 + Math.PI / 2],
};
export const WL = Array.from({ length: 13 }, (_, i) => 415 + i * 23);
/** 波長ごとの RGB の重み。白い光が白になるように、色ごとの和を 1 にする */
export const WT = (() => {
  const w = WL.map((l) => xyzToRgb(cmf(l)));
  const s = [0, 1, 2].map((k) => w.reduce((a, c) => a + c[k], 0));
  return w.map((c) => c.map((v, k) => v / s[k]));
})();
/** 前の偏光板を通る光の割合。後ろの偏光板を通った光を 1 とする */
export function pct(c: Cell, r: Ray, nm: number, rear: number, front: number): number {
  const p = pass(r, rear);
  const o = through(c, r, nm, [p[0], 0, p[1], 0]);
  const q = pass(r, front);
  return (o[0] * q[0] + o[2] * q[1]) ** 2 + (o[1] * q[0] + o[3] * q[1]) ** 2;
}
/** 白い光を当てたときの線形 RGB */
export function rgb(c: Cell, r: Ray, axes: readonly [number, number] = AXES[c.mode]): [number, number, number] {
  const s: [number, number, number] = [0, 0, 0];
  WL.forEach((l, i) => {
    const t = pct(c, r, l, axes[0], axes[1]);
    for (let k = 0; k < 3; k++) s[k] += WT[i][k] * t;
  });
  return s.map((v) => Math.min(1, Math.max(0, v))) as [number, number, number];
}

/** 明るさ 0〜1（線形）にする電圧の表。暗いほうから明るいほうへ 65 段 */
export interface Tone {
  volt: number[];
  /** 65 段の明るさ [0〜1] で、つり合った層 */
  cells: Cell[];
}
export function tones(mode: Mode, make: (m: Mode) => Cell): Tone {
  const { vmax } = KIND[mode];
  const r = ray(0, 0);
  const c = make(mode);
  const vs: number[] = [];
  const ts: number[] = [];
  for (let i = 0; i <= 60; i++) {
    c.v = (vmax * i) / 60;
    c.step(i ? 0.05 : 0.02);
    vs.push(c.v);
    ts.push(pct(c, r, 550, ...AXES[mode]));
  }
  const up = ts[60] > ts[0];
  const [lo, hi] = up ? [ts[0], Math.max(...ts)] : [ts[60], ts[0]];
  const volt = Array.from({ length: 65 }, (_, k) => {
    const want = lo + ((hi - lo) * k) / 64;
    if (up) {
      const i = ts.findIndex((t) => t >= want);
      if (i <= 0) return k ? vs[Math.max(0, i)] : 0;
      return vs[i - 1] + ((want - ts[i - 1]) / (ts[i] - ts[i - 1] || 1)) * (vs[i] - vs[i - 1]);
    }
    if (k === 64) return 0;
    const i = ts.findIndex((t) => t <= want + 1e-9);
    if (i <= 0) return k ? 0 : vmax;
    return vs[i - 1] + ((ts[i - 1] - want) / (ts[i - 1] - ts[i] || 1)) * (vs[i] - vs[i - 1]);
  });
  if (!up) volt[0] = vmax;
  const order = up ? [...volt.keys()] : [...volt.keys()].reverse();
  const cells: Cell[] = [];
  const w = make(mode);
  for (const k of order) {
    w.v = volt[k];
    w.step(0.05);
    const s = make(mode);
    s.th.set(w.th);
    s.ph.set(w.ph);
    s.v = w.v;
    cells[k] = s;
  }
  return { volt, cells };
}
/** 色 k の副画素で、明るさがちょうど i/64 になる段（0〜1）。波長で通り方が違う分を合わせる */
export function fix(t: Tone, mode: Mode): number[][] {
  const r = ray(0, 0);
  const all = t.cells.map((c) => rgb(c, r, AXES[mode]));
  return [0, 1, 2].map((k) => {
    const ys = all.map((c) => c[k]);
    const top = Math.max(...ys);
    return ys.map((_, i) => {
      const want = ys[0] + ((top - ys[0]) * i) / 64;
      const j = ys.findIndex((y) => y >= want - 1e-9);
      if (j <= 0) return 0;
      return (j - 1 + (want - ys[j - 1]) / (ys[j] - ys[j - 1] || 1)) / 64;
    });
  });
}
/**
 * 前の偏光板へ届く光を、波長でまとめた 3 つの値（全体・横と縦の差・斜めの差）にする。各値は線形 RGB。
 * 偏光板の透過軸が a のとき、通る光は (S0 + S1 cos2a + S2 sin2a) / 2
 */
export function stokes(c: Cell, rear: number): [number[], number[], number[]] {
  const r = ray(0, 0);
  const p = pass(r, rear);
  const s: [number[], number[], number[]] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  WL.forEach((l, i) => {
    const o = through(c, r, l, [p[0], 0, p[1], 0]);
    const [x, y] = [o[0] ** 2 + o[1] ** 2, o[2] ** 2 + o[3] ** 2];
    const v = [x + y, x - y, 2 * (o[0] * o[2] + o[1] * o[3])];
    for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) s[j][k] += WT[i][k] * v[j];
  });
  return s;
}
