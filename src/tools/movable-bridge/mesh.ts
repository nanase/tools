/** 立体の形を、頂点の並びとして組み立てる */
import { add, apply, cross, ident, type M4, mul, norm, scl, sub, TAU, type V3 } from './math';
export type Col = string | V3;
/** 質感。0 はふつう、GLASS は窓、METAL は塗った鉄、GLOW は光る物 */
export const MATTE = 0,
  METAL = 1,
  GLASS = 2,
  GLOW = 3;
const cache = new Map<string, V3>();
/** #rrggbb を、計算に使う線形の色にする */
export function lin(c: Col): V3 {
  if (typeof c !== 'string') return c;
  let v = cache.get(c);
  if (!v) {
    const n = parseInt(c.slice(1), 16);
    v = [n >> 16, (n >> 8) & 255, n & 255].map((x) => (x / 255) ** 2.2) as unknown as V3;
    cache.set(c, v);
  }
  return v;
}
/** 1 つの頂点の数の個数。位置 3・法線 3・色 3・質感 1 */
export const FL = 10;

/** 足りなくなったら 2 倍に広げる、頂点の並び */
class Verts {
  private a = new Float32Array(FL * 3 * 256);
  private n = 0;
  put(p: V3, n: V3, c: V3, mat: number): void {
    if (this.n + FL > this.a.length) {
      const b = new Float32Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    const { a } = this;
    let i = this.n;
    a[i++] = p[0];
    a[i++] = p[1];
    a[i++] = p[2];
    a[i++] = n[0];
    a[i++] = n[1];
    a[i++] = n[2];
    a[i++] = c[0];
    a[i++] = c[1];
    a[i++] = c[2];
    a[i++] = mat;
    this.n = i;
  }
  get data(): Float32Array {
    return this.a.subarray(0, this.n);
  }
}

/** 面の並び。in で重ねた行列を通して頂点を置く */
export class Mesh {
  private readonly body = new Verts();
  private readonly skin = new Verts();
  private to = this.body;
  private st: M4[] = [ident()];
  private m = this.st[0];
  private mat = MATTE;
  /** 頂点の並び */
  get d(): Float32Array {
    return this.body.data;
  }
  /** 「しくみ」で透かす、橋の動かない部分 */
  get sh(): Float32Array {
    return this.skin.data;
  }
  /** f で作る物を、透かす部分に入れる */
  shell(f: () => void): void {
    this.to = this.skin;
    f();
    this.to = this.body;
  }
  in(m: M4, f: () => void) {
    this.m = mul(this.m, m);
    this.st.push(this.m);
    f();
    this.st.pop();
    this.m = this.st[this.st.length - 1];
  }
  as(mat: number, f: () => void) {
    const o = this.mat;
    this.mat = mat;
    f();
    this.mat = o;
  }
  tri(a: V3, b: V3, c: V3, col: Col, ns?: [V3, V3, V3]) {
    const p = apply(this.m, a),
      q = apply(this.m, b),
      r = apply(this.m, c),
      n = norm(cross(sub(q, p), sub(r, p))),
      k = lin(col);
    const o = apply(this.m, [0, 0, 0]);
    [p, q, r].forEach((v, i) => {
      const w = ns ? norm(sub(apply(this.m, ns[i]), o)) : n;
      this.to.put(v, w, k, this.mat);
    });
  }
  quad(a: V3, b: V3, c: V3, d: V3, col: Col) {
    this.tri(a, b, c, col);
    this.tri(a, c, d, col);
  }
  /** 直方体。top を渡すと上の面の色を変える */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: Col, top: Col = col) {
    const p = (x: number, y: number, z: number): V3 => [x, y, z];
    this.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), top);
    this.quad(p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0), p(x0, y0, z0), col);
    this.quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), col);
    this.quad(p(x1, y1, z0), p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), col);
    this.quad(p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1), col);
    this.quad(p(x0, y1, z0), p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), col);
  }
  /** 上下で大きさの違う台。low・high は [x0,x1,y0,y1] */
  block(z0: number, low: readonly number[], z1: number, high: readonly number[], col: Col, top: Col = col) {
    const r = (q: readonly number[], z: number): V3[] => [
        [q[0], q[2], z],
        [q[1], q[2], z],
        [q[1], q[3], z],
        [q[0], q[3], z],
      ],
      b = r(low, z0),
      t = r(high, z1);
    this.quad(t[0], t[1], t[2], t[3], top);
    this.quad(b[3], b[2], b[1], b[0], col);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(b[i], b[j], t[j], t[i], col);
    }
  }
  /** p から q への丸棒 */
  rod(p: V3, q: V3, r0: number, col: Col, n = 8, r1 = r0, caps = false) {
    const w = norm(sub(q, p)),
      u = norm(cross(Math.abs(w[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], w)),
      v = cross(w, u);
    const nn = (i: number): V3 => add(scl(u, Math.cos((i / n) * TAU)), scl(v, Math.sin((i / n) * TAU)));
    for (let i = 0; i < n; i++) {
      const a = nn(i),
        b = nn(i + 1),
        p0 = add(p, scl(a, r0)),
        p1 = add(p, scl(b, r0)),
        q0 = add(q, scl(a, r1)),
        q1 = add(q, scl(b, r1));
      this.tri(p0, p1, q1, col, [a, b, b]);
      if (r1 > 1e-4) this.tri(p0, q1, q0, col, [a, b, a]);
      if (caps) {
        this.tri(p, p1, p0, col);
        this.tri(q, q0, q1, col);
      }
    }
  }
  /** p から q への角材。h は上下の太さ、b は横の太さ */
  beam(p: V3, q: V3, b: number, h: number, col: Col) {
    const w = norm(sub(q, p)),
      u = norm(Math.abs(w[2]) > 0.995 ? cross([0, 1, 0], w) : cross([0, 0, 1], w)),
      v = cross(w, u);
    const c = (o: V3, i: number, j: number): V3 => add(o, add(scl(u, (i * b) / 2), scl(v, (j * h) / 2)));
    const s = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (let i = 0; i < 4; i++) {
      const [a, d] = [s[i], s[(i + 1) % 4]];
      this.quad(c(p, a[0], a[1]), c(p, d[0], d[1]), c(q, d[0], d[1]), c(q, a[0], a[1]), col);
    }
    this.quad(c(p, -1, 1), c(p, 1, 1), c(p, 1, -1), c(p, -1, -1), col);
    this.quad(c(q, -1, -1), c(q, 1, -1), c(q, 1, 1), c(q, -1, 1), col);
  }
  /** 折れ線に沿う丸棒 */
  tube(ps: readonly V3[], r: number, col: Col, n = 8) {
    for (let i = 1; i < ps.length; i++) this.rod(ps[i - 1], ps[i], r, col, n);
  }
  ball(c: V3, r: number, col: Col, n = 10, m = 7, k: V3 = [1, 1, 1]) {
    const e = (i: number, j: number): V3 => {
      const a = (i / n) * TAU,
        b = (j / m - 0.5) * Math.PI;
      return [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)];
    };
    const p = (q: V3): V3 => [c[0] + q[0] * r * k[0], c[1] + q[1] * r * k[1], c[2] + q[2] * r * k[2]];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const A = e(i, j),
          B = e(i + 1, j),
          C = e(i + 1, j + 1),
          D = e(i, j + 1);
        if (j > 0) this.tri(p(A), p(B), p(C), col, [A, B, C]);
        if (j < m - 1) this.tri(p(A), p(C), p(D), col, [A, C, D]);
      }
  }
  /** 平面の多角形（反時計回り・凸）を z0〜z1 に押し出す */
  prism(pts: readonly (readonly [number, number])[], z0: number, z1: number, col: Col, top: Col = col) {
    const n = pts.length;
    for (let i = 1; i < n - 1; i++) {
      this.tri([pts[0][0], pts[0][1], z1], [pts[i][0], pts[i][1], z1], [pts[i + 1][0], pts[i + 1][1], z1], top);
      this.tri([pts[0][0], pts[0][1], z0], [pts[i + 1][0], pts[i + 1][1], z0], [pts[i][0], pts[i][1], z0], col);
    }
    for (let i = 0; i < n; i++) {
      const a = pts[i],
        b = pts[(i + 1) % n];
      this.quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1], col);
    }
  }
  /** 三角の屋根。棟は x に沿う */
  gable(x0: number, x1: number, y0: number, y1: number, z: number, h: number, col: Col, wall: Col, eave = 0.4) {
    const m = (y0 + y1) / 2,
      a = x0 - eave,
      b = x1 + eave,
      c = y0 - eave,
      d = y1 + eave,
      zz = z - (eave * h) / (m - y0);
    this.quad([a, c, zz], [b, c, zz], [b, m, z + h], [a, m, z + h], col);
    this.quad([b, d, zz], [a, d, zz], [a, m, z + h], [b, m, z + h], col);
    this.tri([x0, y1, z], [x0, y0, z], [x0, m, z + h], wall);
    this.tri([x1, y0, z], [x1, y1, z], [x1, m, z + h], wall);
  }
  /** 壁の窓。面 y=c（または x=c）に、格子に並べる */
  panes(
    axis: 'x' | 'y',
    c: number,
    out: number,
    a0: number,
    a1: number,
    z0: number,
    z1: number,
    nx: number,
    nz: number,
    w: number,
    h: number,
    col: Col = '#33424d',
  ) {
    this.as(GLASS, () => {
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          const a = a0 + ((i + 0.5) / nx) * (a1 - a0),
            z = z0 + ((j + 0.5) / nz) * (z1 - z0),
            e = c + out * 0.05;
          const q: V3[] =
            axis === 'y'
              ? [
                  [a - w / 2, e, z - h / 2],
                  [a + w / 2, e, z - h / 2],
                  [a + w / 2, e, z + h / 2],
                  [a - w / 2, e, z + h / 2],
                ]
              : [
                  [e, a - w / 2, z - h / 2],
                  [e, a + w / 2, z - h / 2],
                  [e, a + w / 2, z + h / 2],
                  [e, a - w / 2, z + h / 2],
                ];
          if ((axis === 'y') === out > 0) q.reverse();
          this.quad(q[0], q[1], q[2], q[3], col);
        }
    });
  }
}

/** 面の折れ目と縁だけを、線の並び [a, b, 0] にする。平らな面を割る線や、丸棒の縦の線は出さない */
export function edges(d: ArrayLike<number>, deg = 47): Float32Array {
  const id = new Map<string, number>(),
    pt: number[] = [],
    seg = new Map<number, number[]>(),
    K = 2 ** 21,
    cs = Math.cos((deg * Math.PI) / 180);
  const at = (i: number) => {
    const k = `${Math.round(d[i] * 500)},${Math.round(d[i + 1] * 500)},${Math.round(d[i + 2] * 500)}`;
    let v = id.get(k);
    if (v === undefined) {
      v = pt.length / 3;
      id.set(k, v);
      pt.push(d[i], d[i + 1], d[i + 2]);
    }
    return v;
  };
  for (let i = 0; i < d.length; i += FL * 3) {
    const v = [at(i), at(i + FL), at(i + FL * 2)];
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
    const p = v.map((q): V3 => [pt[q * 3], pt[q * 3 + 1], pt[q * 3 + 2]]),
      n = norm(cross(sub(p[1], p[0]), sub(p[2], p[0])));
    for (let k = 0; k < 3; k++) {
      const a = Math.min(v[k], v[(k + 1) % 3]),
        b = Math.max(v[k], v[(k + 1) % 3]),
        e = seg.get(a * K + b);
      if (e) e.push(...n);
      else seg.set(a * K + b, [...n]);
    }
  }
  const o: number[] = [];
  for (const [k, n] of seg) {
    let on = n.length === 3;
    for (let i = 3; i < n.length && !on; i += 3) if (n[0] * n[i] + n[1] * n[i + 1] + n[2] * n[i + 2] < cs) on = true;
    if (on) {
      const a = Math.floor(k / K) * 3,
        b = (k % K) * 3;
      o.push(pt[a], pt[a + 1], pt[a + 2], pt[b], pt[b + 1], pt[b + 2], 0);
    }
  }
  return new Float32Array(o);
}
