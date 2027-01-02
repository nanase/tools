/** 立体の形を作る道具。1 頂点は 位置 3・法線 3・部品 1・材質 1・分解の移動 3 の 11 個の数。単位は mm */
import { cross, norm, type P3 } from '@lib/gfx/solid';

export type { P3 };
export type P2 = [number, number];
export const STRIDE = 11;
/** 遠くから見るときの粗い形を作る間だけ true にする */
export const LOD = { lo: false };
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** SVG の M L C Z（絶対座標）を点の列にする */
export function path(d: string, seg = 8): P2[] {
  if (LOD.lo) seg = 2;
  const out: P2[] = [];
  for (const m of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const n = [...m[2].matchAll(/-?\d*\.?\d+/g)].map((q) => +q[0]);
    if (m[1] === 'M' || m[1] === 'L') for (let i = 0; i + 1 < n.length; i += 2) out.push([n[i], n[i + 1]]);
    if (m[1] === 'C')
      for (let i = 0; i + 5 < n.length; i += 6) {
        const a = out[out.length - 1],
          [x1, y1, x2, y2, x3, y3] = n.slice(i, i + 6);
        for (let k = 1; k <= seg; k++) {
          const t = k / seg,
            u = 1 - t;
          out.push([
            u * u * u * a[0] + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
            u * u * u * a[1] + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
          ]);
        }
      }
  }
  return tidy(out);
}
const area = (p: P2[]) =>
  p.reduce((s, a, i) => {
    const b = p[(i + 1) % p.length];
    return s + a[0] * b[1] - b[0] * a[1];
  }, 0) / 2;
/** 重なる点を除き、左回りにそろえる */
export function tidy(p: P2[], e = 0.02): P2[] {
  const q = p.filter((a, i) => {
    const b = p[(i + p.length - 1) % p.length];
    return Math.hypot(a[0] - b[0], a[1] - b[1]) > e;
  });
  return area(q) < 0 ? q.reverse() : q;
}
/** 半平面 (n・p ≤ d) で切り取る */
export function clip(p: P2[], nx: number, ny: number, d: number): P2[] {
  const f = (a: P2) => nx * a[0] + ny * a[1] - d,
    out: P2[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length],
      fa = f(a),
      fb = f(b);
    if (fa <= 0) out.push(a);
    if (fa < 0 !== fb < 0 && fa !== fb) {
      const t = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  });
  return tidy(out);
}
export const rect = (x0: number, y0: number, x1: number, y1: number): P2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
/** 角を丸めた四角 */
export function rrect(x0: number, y0: number, x1: number, y1: number, r: number, n = 5): P2[] {
  const o: P2[] = [];
  for (const [cx, cy, a] of [
    [x1 - r, y1 - r, 0],
    [x0 + r, y1 - r, 1],
    [x0 + r, y0 + r, 2],
    [x1 - r, y0 + r, 3],
  ])
    for (let i = 0; i <= n; i++) {
      const t = ((a + i / n) * Math.PI) / 2;
      o.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
    }
  return tidy(o);
}
export const circle = (x: number, y: number, r: number, n = 24): P2[] =>
  Array.from({ length: n }, (_, i) => [
    x + r * Math.cos((i / n) * 2 * Math.PI),
    y + r * Math.sin((i / n) * 2 * Math.PI),
  ]);

/** 耳を切って三角形に分ける */
function ears(p: P2[]): [number, number, number][] {
  const ix = p.map((_, i) => i),
    out: [number, number, number][] = [];
  const cr = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (ix.length > 3 && guard++ < 9999) {
    let best = -1;
    for (let i = 0; i < ix.length; i++) {
      const a = p[ix[(i + ix.length - 1) % ix.length]],
        b = p[ix[i]],
        c = p[ix[(i + 1) % ix.length]];
      if (cr(a, b, c) <= 1e-9) continue;
      let ok = true;
      for (const k of ix) {
        const q = p[k];
        if (q === a || q === b || q === c) continue;
        if (cr(a, b, q) >= -1e-9 && cr(b, c, q) >= -1e-9 && cr(c, a, q) >= -1e-9) {
          ok = false;
          break;
        }
      }
      if (ok) {
        best = i;
        break;
      }
    }
    if (best < 0) {
      let m = Infinity;
      for (let i = 0; i < ix.length; i++) {
        const v = Math.abs(cr(p[ix[(i + ix.length - 1) % ix.length]], p[ix[i]], p[ix[(i + 1) % ix.length]]));
        if (v < m) {
          m = v;
          best = i;
        }
      }
    }
    out.push([ix[(best + ix.length - 1) % ix.length], ix[best], ix[(best + 1) % ix.length]]);
    ix.splice(best, 1);
  }
  if (ix.length === 3) out.push([ix[0], ix[1], ix[2]]);
  return out;
}
/** 輪郭を内側へ b だけ縮める */
function inset(p: P2[], b: number): P2[] {
  const n = p.length;
  return p.map((c, i) => {
    const a = p[(i + n - 1) % n],
      d = p[(i + 1) % n];
    const l1 = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1,
      l2 = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1;
    const n1: P2 = [-(c[1] - a[1]) / l1, (c[0] - a[0]) / l1],
      n2: P2 = [-(d[1] - c[1]) / l2, (d[0] - c[0]) / l2];
    const s = 1 + n1[0] * n2[0] + n1[1] * n2[1],
      k = b / Math.max(s, 0.5);
    return [c[0] + (n1[0] + n2[0]) * k, c[1] + (n1[1] + n2[1]) * k];
  });
}
export class Shape {
  d: number[] = [];
  part = 0;
  mat = 0;
  ex: P3 = [0, 0, 0];
  private v(p: P3, n: P3) {
    this.d.push(p[0], p[1], p[2], n[0], n[1], n[2], this.part, this.mat, this.ex[0], this.ex[1], this.ex[2]);
  }
  tri(a: P3, b: P3, c: P3, na?: P3, nb?: P3, nc?: P3) {
    const n = na ?? norm(cross(sub(b, a), sub(c, a)));
    this.v(a, n);
    this.v(b, nb ?? n);
    this.v(c, nc ?? n);
    return this;
  }
  quad(a: P3, b: P3, c: P3, d: P3, na?: P3, nb?: P3, nc?: P3, nd?: P3) {
    return this.tri(a, b, c, na, nb, nc).tri(a, c, d, na, nc, nd);
  }
  /** xy の輪郭を z0〜z1 に押し出す。b は面取り。map で向きを変える */
  ext(
    poly: P2[],
    z0: number,
    z1: number,
    b = 0.35,
    map: (x: number, y: number, z: number) => P3 = (x, y, z) => [x, y, z],
    smooth = 0.8,
  ) {
    if (LOD.lo) b = 0;
    const p = tidy(poly),
      n = p.length,
      q = b > 0 ? inset(p, b) : p;
    const flip = (() => {
      const o = map(0, 0, 0),
        x = sub(map(1, 0, 0), o),
        y = sub(map(0, 1, 0), o),
        z = sub(map(0, 0, 1), o);
      const c = cross(x, y);
      return c[0] * z[0] + c[1] * z[1] + c[2] * z[2] < 0;
    })();
    const o = map(0, 0, 0),
      dir = (x: number, y: number, z: number) => norm(sub(map(x, y, z), o));
    const T = (a: P3, c: P3, e: P3, na: P3, nb: P3, nc: P3) =>
      flip ? this.tri(a, e, c, na, nc, nb) : this.tri(a, c, e, na, nb, nc);
    const en = p.map((a, i) => {
      const c = p[(i + 1) % n],
        l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      return [(c[1] - a[1]) / l, -(c[0] - a[0]) / l] as P2;
    });
    const vn = (i: number, k: number): P2 => {
      const a = en[k],
        c = en[i === k ? (k + n - 1) % n : (k + 1) % n];
      return a[0] * c[0] + a[1] * c[1] > smooth ? [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2] : a;
    };
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n,
        a = p[k],
        c = p[j],
        na = vn(k, k),
        nc = vn(j, k),
        ia = q[k],
        ic = q[j];
      const A = map(a[0], a[1], z0 + b),
        B = map(c[0], c[1], z0 + b),
        C = map(c[0], c[1], z1 - b),
        D = map(a[0], a[1], z1 - b);
      const Na = dir(na[0], na[1], 0),
        Nc = dir(nc[0], nc[1], 0);
      T(A, B, C, Na, Nc, Nc);
      T(A, C, D, Na, Nc, Na);
      if (b > 0) {
        const E = map(ic[0], ic[1], z1),
          F = map(ia[0], ia[1], z1),
          G = map(ic[0], ic[1], z0),
          H = map(ia[0], ia[1], z0);
        const ua = dir(na[0], na[1], 1),
          uc = dir(nc[0], nc[1], 1),
          da = dir(na[0], na[1], -1),
          dc = dir(nc[0], nc[1], -1);
        T(D, C, E, ua, uc, uc);
        T(D, E, F, ua, uc, ua);
        T(H, G, B, da, dc, dc);
        T(H, B, A, da, dc, da);
      }
    }
    const up = dir(0, 0, 1),
      dn = dir(0, 0, -1);
    for (const [i, j, k] of ears(q)) {
      T(map(q[i][0], q[i][1], z1), map(q[j][0], q[j][1], z1), map(q[k][0], q[k][1], z1), up, up, up);
      T(map(q[i][0], q[i][1], z0), map(q[k][0], q[k][1], z0), map(q[j][0], q[j][1], z0), dn, dn, dn);
    }
    return this;
  }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, b = 0.4) {
    return this.ext(rect(x0, y0, x1, y1), z0, z1, b);
  }
  /** o を通り dir に向かう軸のまわりに回した形。prof は [軸の位置, 半径] */
  spin(o: P3, dir: P3, prof: P2[], n = 24, cap = true) {
    if (LOD.lo) n = Math.max(6, Math.round(n * 0.4));
    const w = norm(dir),
      u = norm(cross(Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], w)),
      v = cross(w, u);
    const at = (t: number, r: number, a: number): P3 => {
      const c = Math.cos(a) * r,
        s = Math.sin(a) * r;
      return [
        o[0] + w[0] * t + u[0] * c + v[0] * s,
        o[1] + w[1] * t + u[1] * c + v[1] * s,
        o[2] + w[2] * t + u[2] * c + v[2] * s,
      ];
    };
    const P = cap ? [[prof[0][0], 0] as P2, ...prof, [prof[prof.length - 1][0], 0] as P2] : prof;
    for (let i = 0; i + 1 < P.length; i++) {
      const [a, ra] = P[i],
        [b, rb] = P[i + 1],
        l = Math.hypot(b - a, rb - ra);
      if (l < 1e-6) continue;
      const na = -(rb - ra) / l,
        nr = (b - a) / l,
        m = (t: number): P3 => {
          const p = at(0, 1, t);
          return norm([(p[0] - o[0]) * nr + w[0] * na, (p[1] - o[1]) * nr + w[1] * na, (p[2] - o[2]) * nr + w[2] * na]);
        };
      for (let k = 0; k < n; k++) {
        const t0 = (k / n) * 2 * Math.PI,
          t1 = ((k + 1) / n) * 2 * Math.PI,
          A = at(a, ra, t0),
          B = at(a, ra, t1),
          C = at(b, rb, t1),
          D = at(b, rb, t0),
          m0 = m(t0),
          m1 = m(t1);
        if (ra > 1e-6) this.tri(A, B, C, m0, m1, m1);
        if (rb > 1e-6) this.tri(A, C, D, m0, m1, m0);
      }
    }
    return this;
  }
  /** 針金 */
  tube(ps: P3[], r: number, n = 8) {
    if (LOD.lo) n = 4;
    let u: P3 | null = null;
    const rings = ps.map((p, k) => {
      const w = norm(sub(ps[k + 1] ?? p, ps[k - 1] ?? p));
      if (!u) u = norm(cross(w, Math.abs(w[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1]));
      const d = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
      u = norm([u[0] - w[0] * d, u[1] - w[1] * d, u[2] - w[2] * d]);
      const v = cross(w, u),
        U = u;
      return Array.from({ length: n + 1 }, (_, i) => {
        const a = (i / n) * 2 * Math.PI,
          c = Math.cos(a),
          s = Math.sin(a),
          m: P3 = [U[0] * c + v[0] * s, U[1] * c + v[1] * s, U[2] * c + v[2] * s];
        return { p: [p[0] + m[0] * r, p[1] + m[1] * r, p[2] + m[2] * r] as P3, m };
      });
    });
    for (let k = 1; k < rings.length; k++)
      for (let i = 0; i < n; i++) {
        const A = rings[k - 1][i],
          B = rings[k - 1][i + 1],
          C = rings[k][i + 1],
          D = rings[k][i];
        this.tri(A.p, B.p, C.p, A.m, B.m, C.m).tri(A.p, C.p, D.p, A.m, C.m, D.m);
      }
    for (const [R, s] of [
      [rings[0], -1],
      [rings[rings.length - 1], 1],
    ] as const) {
      const e = s < 0 ? ps[0] : ps[ps.length - 1];
      for (let i = 0; i < n; i++) s > 0 ? this.tri(e, R[i].p, R[i + 1].p) : this.tri(e, R[i + 1].p, R[i].p);
    }
    return this;
  }
}
/** なめらかな曲線の点（Catmull-Rom） */
export function curve(ps: readonly P3[], n = 6): P3[] {
  const seg = LOD.lo ? 2 : n,
    o: P3[] = [];
  for (let i = 0; i + 1 < ps.length; i++) {
    const a = ps[i - 1] ?? ps[i],
      b = ps[i],
      c = ps[i + 1],
      d = ps[i + 2] ?? c;
    for (let k = 0; k < seg; k++) {
      const t = k / seg,
        at = (j: 0 | 1 | 2) =>
          0.5 *
          (2 * b[j] +
            (c[j] - a[j]) * t +
            (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
            (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      o.push([at(0), at(1), at(2)]);
    }
  }
  o.push(ps[ps.length - 1]);
  return o;
}
