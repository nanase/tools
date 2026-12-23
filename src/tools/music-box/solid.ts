/** 立体の部品の形。1 頂点は位置・法線の 6 つの数。x は円筒の軸、y は上、z は手前 [mm] */
export type P3 = readonly [number, number, number];
const TAU = Math.PI * 2;

export class Solid {
  readonly d: number[] = [];
  private v(p: P3, n: P3): void {
    this.d.push(p[0], p[1], p[2], n[0], n[1], n[2]);
  }
  tri(a: P3, b: P3, c: P3, na?: P3, nb?: P3, nc?: P3): this {
    let n = na;
    if (!n) {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
        m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]],
        l = Math.hypot(m[0], m[1], m[2]) || 1;
      n = [m[0] / l, m[1] / l, m[2] / l];
    }
    this.v(a, n);
    this.v(b, nb ?? n);
    this.v(c, nc ?? n);
    return this;
  }
  quad(a: P3, b: P3, c: P3, d: P3): this {
    return this.tri(a, b, c).tri(a, c, d);
  }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): this {
    const p = (i: number, j: number, k: number): P3 => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0];
    this.quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1));
    this.quad(p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0));
    this.quad(p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1));
    this.quad(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0));
    this.quad(p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0));
    return this.quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1));
  }
  /** 輪郭 ps（反時計回り、[横, 縦]）を厚み a〜b に押し出す。面の座標から図の座標へは at で移す */
  slab(
    ps: readonly (readonly [number, number])[],
    a: number,
    b: number,
    at: (u: number, v: number, w: number) => P3,
    c?: readonly [number, number],
  ): this {
    const n = ps.length,
      cx = c?.[0] ?? ps.reduce((s, p) => s + p[0], 0) / n,
      cy = c?.[1] ?? ps.reduce((s, p) => s + p[1], 0) / n;
    for (let i = 0; i < n; i++) {
      const p = ps[i],
        q = ps[(i + 1) % n];
      this.tri(at(cx, cy, b), at(p[0], p[1], b), at(q[0], q[1], b));
      this.tri(at(cx, cy, a), at(q[0], q[1], a), at(p[0], p[1], a));
      this.quad(at(p[0], p[1], a), at(q[0], q[1], a), at(q[0], q[1], b), at(p[0], p[1], b));
    }
    return this;
  }
  /** 軸のまわりに回した形。prof は [軸の位置, 半径] の並び。角ばった所は同じ点を 2 度書かなくても面ごとに分かれる */
  lathe(
    prof: readonly (readonly [number, number])[],
    n: number,
    at: (u: number, v: number, w: number) => P3,
    dir: (u: number, v: number, w: number) => P3 = at,
  ): this {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [a, ra] = prof[i],
        [b, rb] = prof[i + 1],
        l = Math.hypot(b - a, rb - ra) || 1,
        na = -(rb - ra) / l,
        nr = (b - a) / l;
      for (let k = 0; k < n; k++) {
        const t0 = (k / n) * TAU,
          t1 = ((k + 1) / n) * TAU,
          p = (w: number, r: number, t: number): P3 => at(r * Math.cos(t), r * Math.sin(t), w),
          m = (t: number): P3 => dir(nr * Math.cos(t), nr * Math.sin(t), na);
        const A = p(a, ra, t0),
          B = p(a, ra, t1),
          C = p(b, rb, t1),
          D = p(b, rb, t0);
        if (ra > 1e-6) this.tri(A, B, C, m(t0), m(t1), m(t1));
        if (rb > 1e-6) this.tri(A, C, D, m(t0), m(t1), m(t0));
      }
    }
    return this;
  }
}
/** 面の座標 (u, v) を y–z 平面に、厚みを x に */
export const alongX =
  (y = 0, z = 0) =>
  (u: number, v: number, w: number): P3 => [w, y + v, z - u];
export const alongY =
  (x = 0, z = 0) =>
  (u: number, v: number, w: number): P3 => [x + u, w, z - v];

/** 歯車の輪郭 */
export function gearOutline(r: number, n: number, h: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++)
    for (const [f, k] of [
      [-0.27, -h * 0.55],
      [-0.12, h * 0.45],
      [0.12, h * 0.45],
      [0.27, -h * 0.55],
    ]) {
      const a = ((i + f) / n) * TAU;
      out.push([(r + k) * Math.cos(a), (r + k) * Math.sin(a)]);
    }
  return out;
}
/** 丸い穴を並べて肉を抜いた歯車（腕つき） */
export function wheel(
  s: Solid,
  r: number,
  n: number,
  h: number,
  a: number,
  b: number,
  arms: number,
  at: (u: number, v: number, w: number) => P3,
): void {
  const o = gearOutline(r, n, h),
    ri = r - h * 1.7,
    rh = Math.max(1.1, r * 0.24),
    N = o.length;
  if (!arms) {
    s.slab(o, a, b, at, [0, 0]);
    return;
  }
  const ring = (rad: number, i: number): [number, number] => {
    const p = o[((i % N) + N) % N],
      l = Math.hypot(p[0], p[1]);
    return [(p[0] / l) * rad, (p[1] / l) * rad];
  };
  for (let i = 0; i < N; i++) {
    const p = o[i],
      q = o[(i + 1) % N],
      p1 = ring(ri, i),
      q1 = ring(ri, i + 1);
    s.quad(at(p1[0], p1[1], b), at(p[0], p[1], b), at(q[0], q[1], b), at(q1[0], q1[1], b));
    s.quad(at(q1[0], q1[1], a), at(q[0], q[1], a), at(p[0], p[1], a), at(p1[0], p1[1], a));
    s.quad(at(p[0], p[1], a), at(q[0], q[1], a), at(q[0], q[1], b), at(p[0], p[1], b));
    s.quad(at(q1[0], q1[1], a), at(p1[0], p1[1], a), at(p1[0], p1[1], b), at(q1[0], q1[1], b));
  }
  s.lathe(
    [
      [a, 0],
      [a, rh],
      [b, rh],
      [b, 0],
    ],
    24,
    at,
    dirOf(at),
  );
  for (let k = 0; k < arms; k++) {
    const t = (k / arms) * TAU,
      c = Math.cos(t),
      n1 = Math.sin(t),
      w0 = r * 0.1,
      w1 = r * 0.07,
      P = (rad: number, w: number): [number, number] => [rad * c - w * n1, rad * n1 + w * c];
    s.slab([P(rh * 0.9, -w0), P(ri + 0.05, -w1), P(ri + 0.05, w1), P(rh * 0.9, w0)], a, b, at);
  }
}
/** 位置をずらさない向きだけの変換 */
export const dirOf =
  (at: (u: number, v: number, w: number) => P3) =>
  (u: number, v: number, w: number): P3 => {
    const o = at(0, 0, 0),
      p = at(u, v, w);
    return [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
  };

/* ---------- 行列（列の順） ---------- */
export type M4 = Float32Array<ArrayBuffer>;
export function mul(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export const ident = (): M4 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export const move = (x: number, y: number, z: number): M4 =>
  new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
/** x 軸のまわり。正の向きで、手前（+z）が上（+y）へ動く */
export function spinX(a: number, x: number, y: number, z: number): M4 {
  const c = Math.cos(a),
    s = Math.sin(a);
  return new Float32Array([1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, x, y, z, 1]);
}
export function spinY(a: number, x: number, y: number, z: number): M4 {
  const c = Math.cos(a),
    s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, y, z, 1]);
}
export function look(eye: P3, to: P3, up: P3 = [0, 1, 0]): M4 {
  const nz = norm([eye[0] - to[0], eye[1] - to[1], eye[2] - to[2]]),
    nx = norm(cross(up, nz)),
    ny = cross(nz, nx),
    d = (a: P3): number => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
  return new Float32Array([
    nx[0],
    ny[0],
    nz[0],
    0,
    nx[1],
    ny[1],
    nz[1],
    0,
    nx[2],
    ny[2],
    nz[2],
    0,
    d(nx),
    d(ny),
    d(nz),
    1,
  ]);
}
export function persp(f: number, asp: number, n: number, far: number): M4 {
  return new Float32Array([
    f / asp,
    0,
    0,
    0,
    0,
    f,
    0,
    0,
    0,
    0,
    (far + n) / (n - far),
    -1,
    0,
    0,
    (2 * far * n) / (n - far),
    0,
  ]);
}
export function ortho(w: number, h: number, n: number, f: number): M4 {
  return new Float32Array([1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]);
}
export const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a: P3): P3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
