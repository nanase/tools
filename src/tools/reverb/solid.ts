/** 部屋の 3D モデルの三角形の配列（DOM に依存しない）。1 頂点は位置・法線・色・柄の番号の 10 個の数で、z が上 */
import type { Vec3 } from './room';

export type RGB = readonly [number, number, number];
export const FLOATS = 10;
const TAU = 2 * Math.PI;

/** 面の柄（シェーダが位置から描く） */
export const T = {
  plain: 0,
  concrete: 1,
  brick: 2,
  stone: 3,
  tile: 4,
  planks: 5,
  panels: 6,
  carpet: 7,
  absorb: 8,
  grass: 9,
  gypsum: 10,
  paving: 11,
  /** 光る面（向きによらず同じ明るさ） */
  glow: 12,
  weave: 13,
  /** 音源と聞き手（暗い部屋でも沈まない明るさ） */
  mark: 14,
  /** 光を通す面（夜でも明るい） */
  lit: 15,
} as const;

/** 音源か聞き手が rad [m] より近いときは描かない部分（頂点の from 番目から to 番目の手前まで） */
export interface Loose {
  x: number;
  y: number;
  rad: number;
  from: number;
  to: number;
}

export class Solid {
  readonly data: number[] = [];
  readonly loose: Loose[] = [];

  get count(): number {
    return this.data.length / FLOATS;
  }

  /** make が足す立体を、近づくと描かない部分にする */
  avoid(x: number, y: number, rad: number, make: () => void): void {
    const from = this.count;
    make();
    this.loose.push({ x, y, rad, from, to: this.count });
  }

  tri(p: Vec3, q: Vec3, r: Vec3, c: RGB, t = 0): void {
    const ux = q[0] - p[0],
      uy = q[1] - p[1],
      uz = q[2] - p[2],
      vx = r[0] - p[0],
      vy = r[1] - p[1],
      vz = r[2] - p[2],
      nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      l = Math.hypot(nx, ny, nz) || 1;
    for (const s of [p, q, r]) this.data.push(s[0], s[1], s[2], nx / l, ny / l, nz / l, c[0], c[1], c[2], t);
  }

  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, col: RGB, t = 0): void {
    this.tri(a, b, c, col, t);
    this.tri(a, c, d, col, t);
  }

  /** 軸に平行な箱。top は上の面の色 */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: RGB, t = 0, top = c, tt = t): void {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], top, tt);
    this.quad([x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], c, t);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], c, t);
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], c, t);
    this.quad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], c, t);
    this.quad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], c, t);
  }

  /** 縦の軸の回転体。prof は [半径, 高さ] を下から並べる */
  lathe(x: number, y: number, prof: readonly (readonly [number, number])[], c: RGB, n = 14, t = 0): void {
    const p = (i: number, [r, z]: readonly [number, number]): Vec3 => [
      x + r * Math.cos((i / n) * TAU),
      y + r * Math.sin((i / n) * TAU),
      z,
    ];
    for (let j = 1; j < prof.length; j++)
      for (let i = 0; i < n; i++) {
        const a = prof[j - 1],
          b = prof[j];
        if (a[0] > 0) this.tri(p(i, a), p(i + 1, a), p(i + 1, b), c, t);
        if (b[0] > 0) this.tri(p(i, a), p(i + 1, b), p(i, b), c, t);
      }
  }

  /** 2 点を結ぶ細い角柱 */
  rod(a: Vec3, b: Vec3, r: number, c: RGB, t = 0): void {
    const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l = Math.hypot(...d) || 1,
      e: Vec3 = Math.abs(d[2]) > 0.9 * l ? [1, 0, 0] : [0, 0, 1],
      cr = (p: Vec3, q: Vec3): Vec3 => [
        p[1] * q[2] - p[2] * q[1],
        p[2] * q[0] - p[0] * q[2],
        p[0] * q[1] - p[1] * q[0],
      ],
      un = (p: Vec3): Vec3 => {
        const h = Math.hypot(...p) || 1;
        return [p[0] / h, p[1] / h, p[2] / h];
      },
      u = un(cr(d, e)),
      v = un(cr(d, u)),
      n = 6,
      at = (o: Vec3, i: number): Vec3 => {
        const s = r * Math.cos((i / n) * TAU),
          t = r * Math.sin((i / n) * TAU);
        return [o[0] + u[0] * s + v[0] * t, o[1] + u[1] * s + v[1] * t, o[2] + u[2] * s + v[2] * t];
      };
    for (let i = 0; i < n; i++) this.quad(at(a, i + 1), at(a, i), at(b, i), at(b, i + 1), c, t);
  }

  ball(x: number, y: number, z: number, r: number, c: RGB, n = 12, m = 8, tall = 1, t = 0): void {
    this.lathe(
      x,
      y,
      Array.from({ length: m + 1 }, (_, j) => {
        const b = (j / m - 0.5) * Math.PI;
        return [j === 0 || j === m ? 0 : r * Math.cos(b), z + r * tall * Math.sin(b)] as const;
      }),
      c,
      n,
      t,
    );
  }
}
