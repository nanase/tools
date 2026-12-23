/** 立体の三角形の並び。1 頂点は位置・法線・色・光り方（0 で光を受け、1 で自分の色のまま光る）の 10 個の数で、z が上 */
import { TAU } from './model';

export type RGB = readonly [r: number, g: number, b: number];
export type Point = readonly [x: number, y: number, z: number];

export const FLOATS = 10;

/** #rrggbb を 0〜1 の 3 つの数にする */
export const rgb = (hex: string): RGB => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
/** 明るさを k 倍にする */
export const tone = (c: RGB, k: number): RGB => [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];

/** 部品の置き方（3×3 の行列と平行移動）。m は行ごとに並べる */
export class At {
  constructor(
    readonly m: readonly number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1],
    readonly t: Point = [0, 0, 0],
  ) {}

  dir([x, y, z]: Point): Point {
    const m = this.m;
    return [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
  }
  pos(p: Point): Point {
    const d = this.dir(p);
    return [d[0] + this.t[0], d[1] + this.t[1], d[2] + this.t[2]];
  }
  private by(b: readonly number[]): At {
    const a = this.m,
      o: number[] = [];
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]);
    return new At(o, this.t);
  }
  move(x: number, y: number, z = 0): At {
    return new At(this.m, this.pos([x, y, z]));
  }
  scale(x: number, y = x, z = x): At {
    return this.by([x, 0, 0, 0, y, 0, 0, 0, z]);
  }
  /** z 軸のまわり（上から見て反時計回り） */
  turn(a: number): At {
    const c = Math.cos(a),
      s = Math.sin(a);
    return this.by([c, -s, 0, s, c, 0, 0, 0, 1]);
  }
  /** x 軸のまわり */
  tipX(a: number): At {
    const c = Math.cos(a),
      s = Math.sin(a);
    return this.by([1, 0, 0, 0, c, -s, 0, s, c]);
  }
  /** y 軸のまわり */
  tipY(a: number): At {
    const c = Math.cos(a),
      s = Math.sin(a);
    return this.by([c, 0, s, 0, 1, 0, -s, 0, c]);
  }
}

const cross = (a: Point, b: Point): Point => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a: Point): Point => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export class Mesh {
  readonly data: number[] = [];

  private put(p: Point, n: Point, c: RGB, e: number): void {
    this.data.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], e);
  }

  tri(at: At, p: Point, q: Point, r: Point, c: RGB, e = 0): void {
    const P = at.pos(p),
      Q = at.pos(q),
      R = at.pos(r),
      n = norm(cross(sub(Q, P), sub(R, P)));
    for (const v of [P, Q, R]) this.put(v, n, c, e);
  }
  quad(at: At, a: Point, b: Point, c: Point, d: Point, col: RGB, e = 0): void {
    this.tri(at, a, b, c, col, e);
    this.tri(at, a, c, d, col, e);
  }

  /** 箱。top を渡すと上の面だけ色を変える */
  box(at: At, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: RGB, top = c, e = 0): void {
    this.quad(at, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], top, e);
    this.quad(at, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], c, e);
    this.quad(at, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], c, e);
    this.quad(at, [x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], c, e);
    this.quad(at, [x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], c, e);
  }

  /** 角を丸めた箱（上の縁を r だけ面取りする） */
  soft(at: At, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, r: number, c: RGB): void {
    const ring = (i: number, z: number): Point[] => [
        [x0 + i, y0 + i, z],
        [x1 - i, y0 + i, z],
        [x1 - i, y1 - i, z],
        [x0 + i, y1 - i, z],
      ],
      rs = [ring(0, z0), ring(0, z1 - r), ring(r * 0.3, z1 - r * 0.3), ring(r, z1)];
    for (let k = 0; k < 3; k++)
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        this.quad(at, rs[k][i], rs[k][j], rs[k + 1][j], rs[k + 1][i], c);
      }
    this.quad(at, rs[3][0], rs[3][1], rs[3][2], rs[3][3], c);
  }

  /** なめらかな楕円体。中心 (x, y, z)、半径 (a, b, h) */
  ball(at: At, x: number, y: number, z: number, a: number, b: number, h: number, c: RGB, e = 0, n = 12, m = 7): void {
    /* 経線と緯線の交点を 1 度だけ計算する */
    const grid: [Point, Point][] = [];
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++) {
        const t = (i / n) * TAU,
          u = (j / m - 0.5) * Math.PI,
          cx = Math.cos(u) * Math.cos(t),
          cy = Math.cos(u) * Math.sin(t),
          cz = Math.sin(u);
        grid.push([at.pos([x + a * cx, y + b * cy, z + h * cz]), norm(at.dir([cx / a, cy / b, cz / h]))]);
      }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const A = grid[i * (m + 1) + j],
          B = grid[(i + 1) * (m + 1) + j],
          C = grid[(i + 1) * (m + 1) + j + 1],
          D = grid[i * (m + 1) + j + 1];
        if (j < m - 1) for (const q of [A, C, D]) this.put(q[0], q[1], c, e);
        if (j > 0) for (const q of [A, B, C]) this.put(q[0], q[1], c, e);
      }
  }

  /** 立てた円柱（上の半径 r1 で円すい台）。ふたも張る */
  post(
    at: At,
    x: number,
    y: number,
    r0: number,
    z0: number,
    z1: number,
    c: RGB,
    r1 = r0,
    n = 12,
    top = c,
    e = 0,
  ): void {
    const sl = (r0 - r1) / (z1 - z0 || 1);
    for (let i = 0; i < n; i++) {
      const t = (i / n) * TAU,
        u = ((i + 1) / n) * TAU,
        p = (a: number, r: number, z: number): Point => at.pos([x + r * Math.cos(a), y + r * Math.sin(a), z]),
        q = (a: number): Point => norm(at.dir([Math.cos(a), Math.sin(a), sl]));
      const A = p(t, r0, z0),
        B = p(u, r0, z0),
        C = p(u, r1, z1),
        D = p(t, r1, z1),
        nt = q(t),
        nu = q(u);
      this.put(A, nt, c, e);
      this.put(B, nu, c, e);
      this.put(C, nu, c, e);
      this.put(A, nt, c, e);
      this.put(C, nu, c, e);
      this.put(D, nt, c, e);
      if (r1 > 0.001)
        this.tri(
          at,
          [x, y, z1],
          [x + r1 * Math.cos(t), y + r1 * Math.sin(t), z1],
          [x + r1 * Math.cos(u), y + r1 * Math.sin(u), z1],
          top,
          e,
        );
    }
  }

  /** 2 点をつなぐ棒 */
  rod(at: At, p: Point, q: Point, r: number, c: RGB, r1 = r, n = 7): void {
    const d = sub(q, p),
      l = Math.hypot(d[0], d[1], d[2]),
      a = at
        .move(p[0], p[1], p[2])
        .turn(Math.atan2(d[1], d[0]))
        .tipY(Math.acos(Math.max(-1, Math.min(1, d[2] / (l || 1)))));
    this.post(a, 0, 0, r, 0, l, c, r1, n);
  }

  /** 平らな円板 */
  disc(at: At, x: number, y: number, z: number, r: number, c: RGB, n = 20, ry = r, e = 0): void {
    for (let i = 0; i < n; i++) {
      const t = (i / n) * TAU,
        u = ((i + 1) / n) * TAU;
      this.tri(
        at,
        [x, y, z],
        [x + r * Math.cos(t), y + ry * Math.sin(t), z],
        [x + r * Math.cos(u), y + ry * Math.sin(u), z],
        c,
        e,
      );
    }
  }
}
