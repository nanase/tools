/**
 * 透き通った氷の結晶の絵（SVG の部品）。平行投影で見ると、1 つの面から入った視線はどれも同じ向きに曲がるので、
 * 面の組ごとに色の決まった多角形に分けられる。視線を屈折・反射させて面の組をたどり、周りの明るさを引いて塗る
 */
import { N550, type V3 } from './labels';
import { fresnel } from './trace';

const N_ICE = N550;

export type RGB = [number, number, number];
/** 平面: 外向きの法線と、中心からの距離 */
export interface Plane {
  n: V3;
  h: number;
}
/** 見る向き（中心から目へ）と、画面の右・上 */
export interface View {
  cam: V3;
  rt: V3;
  up: V3;
}
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export function viewFrom(az: number, alt: number): View {
  const c = Math.cos(alt),
    cam: V3 = [c * Math.cos(az), c * Math.sin(az), Math.sin(alt)],
    rt: V3 = [-Math.sin(az), Math.cos(az), 0];
  return {
    cam,
    rt,
    up: [cam[1] * rt[2] - cam[2] * rt[1], cam[2] * rt[0] - cam[0] * rt[2], cam[0] * rt[1] - cam[1] * rt[0]],
  };
}
export const reflect = (d: V3, n: V3): V3 => add(d, n, -2 * dot(d, n));
/** 屈折（n は入ってくる側の法線、eta は入射側 ÷ 透過側の屈折率）。全反射なら null */
export function refract(d: V3, n: V3, eta: number): V3 | null {
  const c = -dot(d, n),
    k = 1 - eta * eta * (1 - c * c);
  if (k < 0) return null;
  const m = eta * c - Math.sqrt(k);
  return [eta * d[0] + m * n[0], eta * d[1] + m * n[1], eta * d[2] + m * n[2]];
}

/** 画面の (u, v) で決まる点: o + u·a + v·b */
interface Affine {
  o: V3;
  a: V3;
  b: V3;
}
type P2 = [number, number];
/** 1 次式 c + u·x + v·y */
type Lin = [number, number, number];
const cut = (poly: P2[], f: Lin): P2[] => {
  const out: P2[] = [],
    at = (p: P2) => f[0] + f[1] * p[0] + f[2] * p[1];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length],
      a = at(p),
      b = at(q);
    if (a >= 0) out.push(p);
    if (a >= 0 !== b >= 0) {
      const t = a / (a - b);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  /* ほぼ重なった頂点を 1 つにする（残すと、計算の末尾の桁の違いで頂点の数が変わり、重心と色がずれる） */
  return out.filter((p, i) => {
    const q = out[(i + 1) % out.length];
    return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 1e-6;
  });
};
const areaOf = (p: P2[]) => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    s += p[i][0] * q[1] - p[i][1] * q[0];
  }
  return Math.abs(s) / 2;
};

/** 色の決まった多角形と、中の明るさの傾き（両端の点と色） */
export interface Cell {
  poly: P2[];
  from: P2;
  to: P2;
  c0: RGB;
  c1: RGB;
  /** 見えている面の番号（planes の番号） */
  face: number;
}

/**
 * 結晶を面の組ごとの多角形に分けて塗る。env は向きと点から周りの明るさを返す。
 * tint は長さ 1 を進んだときに残る光の割合。depth は中で反射をたどる回数
 */
export function iceCells(planes: Plane[], V: View, env: (d: V3, p: V3) => RGB, tint: RGB, depth: number): Cell[] {
  const R = Math.max(...planes.map((p) => p.h)) * 3,
    all: P2[] = [
      [-R, -R],
      [R, -R],
      [R, R],
      [-R, R],
    ],
    D: V3 = [-V.cam[0], -V.cam[1], -V.cam[2]],
    out: Cell[] = [];
  const tOf = (m: Affine, d: V3, p: Plane): Lin => {
    const k = 1 / dot(p.n, d);
    return [k * (p.h - dot(p.n, m.o)), -k * dot(p.n, m.a), -k * dot(p.n, m.b)];
  };
  const sub = (a: Lin, b: Lin): Lin => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const go = (m: Affine, d: V3, t: Lin): Affine => ({
    o: add(m.o, d, t[0]),
    a: add(m.a, d, t[1]),
    b: add(m.b, d, t[2]),
  });
  type Term = { m: Affine; d: V3; w: RGB };
  /** 溜めた光（どれも画面の点の関数）を、多角形の中の 1 次の傾きにして出す */
  const emit = (poly: P2[], terms: Term[], face: number) => {
    const at = (q: P2): RGB => {
      const c: RGB = [0, 0, 0];
      for (const { m, d, w } of terms) {
        const e = env(d, add(add(m.o, m.a, q[0]), m.b, q[1]));
        for (let i = 0; i < 3; i++) c[i] += w[i] * e[i];
      }
      return c;
    };
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length,
      cy = poly.reduce((s, p) => s + p[1], 0) / poly.length,
      lum = (c: RGB) => 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2],
      h = 0.05,
      l0 = lum(at([cx, cy])),
      gx = lum(at([cx + h, cy])) - l0,
      gy = lum(at([cx, cy + h])) - l0,
      gl = Math.hypot(gx, gy) || 1,
      ux = gx / gl,
      uy = gy / gl;
    let lo = 0,
      hi = 0;
    for (const p of poly) {
      const s = (p[0] - cx) * ux + (p[1] - cy) * uy;
      lo = Math.min(lo, s);
      hi = Math.max(hi, s);
    }
    const from: P2 = [cx + lo * ux, cy + lo * uy],
      to: P2 = [cx + hi * ux, cy + hi * uy];
    out.push({ poly, from, to, c0: at(from), c1: at(to), face });
  };
  const inside = (poly: P2[], m: Affine, d: V3, w: RGB, terms: Term[], left: number, face: number, cur: number) => {
    const ex = planes.map((p, i) => (i !== cur && dot(p.n, d) > 1e-6 ? i : -1)).filter((i) => i >= 0),
      ts = new Map(ex.map((i) => [i, tOf(m, d, planes[i])]));
    for (const i of ex) {
      let q = poly;
      const ti = ts.get(i) as Lin;
      for (const j of ex) if (j !== i && q.length > 2) q = cut(q, sub(ts.get(j) as Lin, ti));
      if (q.length < 3 || areaOf(q) < 2e-5) continue;
      const m2 = go(m, d, ti),
        c = q.reduce((s, p) => [s[0] + p[0] / q.length, s[1] + p[1] / q.length] as P2, [0, 0] as P2),
        len = Math.max(0, ti[0] + ti[1] * c[0] + ti[2] * c[1]),
        w2 = w.map((x, k) => x * tint[k] ** len) as RGB,
        n = planes[i].n,
        r = fresnel(dot(n, d), N_ICE),
        o = refract(d, [-n[0], -n[1], -n[2]], N_ICE),
        t2 = [...terms];
      if (o && r < 1) t2.push({ m: m2, d: o, w: w2.map((x) => x * (1 - r)) as RGB });
      const w3 = w2.map((x) => x * r) as RGB,
        d2 = reflect(d, n);
      if (r < 0.12) emit(q, t2, face);
      else if (left <= 0) {
        t2.push({ m: m2, d: d2, w: w3 });
        emit(q, t2, face);
      } else inside(q, m2, d2, w3, t2, left - 1, face, i);
    }
  };
  const m0: Affine = { o: [0, 0, 0], a: V.rt, b: V.up },
    T = planes.map((p) => (Math.abs(dot(p.n, D)) > 1e-6 ? tOf(m0, D, p) : null));
  planes.forEach((p, i) => {
    const ti = T[i];
    if (!ti || dot(p.n, D) >= 0) return;
    let q = all;
    planes.forEach((s, j) => {
      const tj = T[j];
      if (j === i || q.length < 3) return;
      if (!tj) return;
      q = cut(q, dot(s.n, D) < 0 ? sub(ti, tj) : sub(tj, ti));
    });
    if (q.length < 3 || areaOf(q) < 2e-5) return;
    const m = go(m0, D, ti),
      r = fresnel(-dot(p.n, D), 1 / N_ICE),
      d = refract(D, p.n, 1 / N_ICE) as V3;
    inside(q, m, d, [1 - r, 1 - r, 1 - r], [{ m, d: reflect(D, p.n), w: [r, r, r] }], depth, i, i);
  });
  return out;
}
