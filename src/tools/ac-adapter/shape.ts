/** 部品の形を三角形で組む。長さは mm、Y が上、Z が手前 */
import { cross, type M4, move, sub, unit, type V3 } from './matrix';

export type P2 = readonly [number, number];
const TAU = Math.PI * 2;

/** 位置と法線を並べた三角形の列 */
export class Shape {
  readonly d: number[] = [];
  tri(a: V3, b: V3, c: V3, na: V3, nb = na, nc = na): this {
    this.d.push(...a, ...na, ...b, ...nb, ...c, ...nc);
    return this;
  }
  quad(a: V3, b: V3, c: V3, d: V3, n?: V3): this {
    const m = n ?? unit(cross(sub(b, a), sub(c, a)));
    return this.tri(a, b, c, m).tri(a, c, d, m);
  }
  add(o: Shape, m: M4 = move(0, 0, 0)): this {
    for (let i = 0; i < o.d.length; i += 6) {
      const [x, y, z, a, b, c] = o.d.slice(i, i + 6);
      this.d.push(
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
        m[0] * a + m[4] * b + m[8] * c,
        m[1] * a + m[5] * b + m[9] * c,
        m[2] * a + m[6] * b + m[10] * c,
      );
    }
    return this;
  }
}
/** 断面 [半径, 高さ] を Y 軸のまわりに回す。断面は下から上への向きで外側が表 */
export function lathe(ps: readonly P2[], seg = 48): Shape {
  const s = new Shape();
  for (let i = 0; i + 1 < ps.length; i++) {
    const [r0, y0] = ps[i],
      [r1, y1] = ps[i + 1],
      l = Math.hypot(r1 - r0, y1 - y0) || 1,
      nr = (y1 - y0) / l,
      ny = -(r1 - r0) / l;
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * TAU,
        b = ((k + 1) / seg) * TAU,
        p = (r: number, y: number, t: number): V3 => [r * Math.cos(t), y, -r * Math.sin(t)],
        n = (t: number): V3 => [nr * Math.cos(t), ny, -nr * Math.sin(t)];
      s.tri(p(r0, y0, a), p(r0, y0, b), p(r1, y1, b), n(a), n(b), n(b)).tri(
        p(r0, y0, a),
        p(r1, y1, b),
        p(r1, y1, a),
        n(a),
        n(b),
        n(a),
      );
    }
  }
  return s;
}
/** 角を落とした円柱 */
export const cyl = (r: number, y0: number, y1: number, seg = 48, c = Math.min(0.5, r * 0.15)): Shape =>
  lathe(
    [
      [0, y0],
      [r - c, y0],
      [r, y0 + c],
      [r, y1 - c],
      [r - c, y1],
      [0, y1],
    ],
    seg,
  );
/** 中心から見渡せる輪郭 [x, z] を y0 から y1 まで伸ばし、上の角を c だけ落とす */
export function prism(ps: readonly P2[], y0: number, y1: number, c = 0.5): Shape {
  const s = new Shape(),
    n = ps.length,
    mx = ps.reduce((a, p) => a + p[0], 0) / n,
    mz = ps.reduce((a, p) => a + p[1], 0) / n;
  const inn = ps.map((p, i): P2 => {
    const a = ps[(i + n - 1) % n],
      b = ps[(i + 1) % n],
      d1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1,
      d2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    let nx = (p[1] - a[1]) / d1 + (b[1] - p[1]) / d2,
      nz = -(p[0] - a[0]) / d1 - (b[0] - p[0]) / d2;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    if (nx * (p[0] - mx) + nz * (p[1] - mz) < 0) {
      nx = -nx;
      nz = -nz;
    }
    return [p[0] - nx * c, p[1] - nz * c];
  });
  for (let i = 0; i < n; i++) {
    const [ax, az] = ps[i],
      [bx, bz] = ps[(i + 1) % n],
      [cx, cz] = inn[i],
      [dx, dz] = inn[(i + 1) % n];
    let nx = bz - az,
      nz = ax - bx;
    if (nx * ((ax + bx) / 2 - mx) + nz * ((az + bz) / 2 - mz) < 0) {
      nx = -nx;
      nz = -nz;
    }
    const m = unit([nx, 0, nz]);
    s.quad([ax, y0, az], [bx, y0, bz], [bx, y1 - c, bz], [ax, y1 - c, az], m);
    s.quad([ax, y1 - c, az], [bx, y1 - c, bz], [dx, y1, dz], [cx, y1, cz], unit([m[0], 1, m[2]]));
    s.tri([mx, y1, mz], [cx, y1, cz], [dx, y1, dz], [0, 1, 0]);
    s.tri([mx, y0, mz], [ax, y0, az], [bx, y0, bz], [0, -1, 0]);
  }
  return s;
}
/** 角の丸い板 */
export function slab(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, r = 1, c = 0.4): Shape {
  const ps: P2[] = [],
    q = 6;
  for (const [cx, cz, a] of [
    [x1 - r, z1 - r, 0],
    [x0 + r, z1 - r, 1],
    [x0 + r, z0 + r, 2],
    [x1 - r, z0 + r, 3],
  ])
    for (let i = 0; i <= q; i++) {
      const t = ((a + i / q) * Math.PI) / 2;
      ps.push([cx + r * Math.cos(t), cz + r * Math.sin(t)]);
    }
  return prism(ps, y0, y1, c);
}
/** 点の列をなめらかにつないだ丸い管 */
export function tube(ps: readonly V3[], r: number, seg = 10, smooth = 6): Shape {
  const s = new Shape(),
    P = smooth > 1 ? spline(ps, smooth) : [...ps],
    n = P.length;
  let up: V3 = [0, 1, 0];
  const rings: { p: V3; u: V3; v: V3 }[] = P.map((p, i) => {
    const a = P[Math.max(0, i - 1)],
      b = P[Math.min(n - 1, i + 1)],
      t = unit(sub(b, a));
    if (Math.abs(t[0] * up[0] + t[1] * up[1] + t[2] * up[2]) > 0.95) up = Math.abs(t[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
    const u = unit(cross(up, t)),
      v = cross(t, u);
    up = v;
    return { p, u, v };
  });
  const at = (k: number, a: number): [V3, V3] => {
    const { p, u, v } = rings[k],
      c = Math.cos(a),
      q = Math.sin(a),
      d: V3 = [u[0] * c + v[0] * q, u[1] * c + v[1] * q, u[2] * c + v[2] * q];
    return [[p[0] + d[0] * r, p[1] + d[1] * r, p[2] + d[2] * r], d];
  };
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * TAU,
        b = ((k + 1) / seg) * TAU,
        [p0, n0] = at(i, a),
        [p1, n1] = at(i, b),
        [p2, n2] = at(i + 1, b),
        [p3, n3] = at(i + 1, a);
      s.tri(p0, p1, p2, n0, n1, n2).tri(p0, p2, p3, n0, n2, n3);
    }
  return s;
}
/** Catmull-Rom で点を足す */
function spline(ps: readonly V3[], k: number): V3[] {
  const o: V3[] = [],
    n = ps.length,
    g = (i: number) => ps[Math.min(n - 1, Math.max(0, i))];
  for (let i = 0; i < n - 1; i++) {
    const [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)];
    for (let j = 0; j < k; j++) {
      const t = j / k;
      o.push(
        [0, 1, 2].map(
          (q) =>
            0.5 *
            (2 * b[q] +
              (c[q] - a[q]) * t +
              (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t +
              (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3),
        ) as unknown as V3,
      );
    }
  }
  o.push(ps[n - 1]);
  return o;
}
/** 角ばった箱（角を c だけ落とす） */
export const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c = 0.25): Shape =>
  prism(
    [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ],
    y0,
    y1,
    c,
  );
