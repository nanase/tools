/** 立体図の三角形の並び。1 頂点は位置・法線・色の 9 つの数で、z が上。法線が 0 の面は、向きによらず同じ明るさで塗る（灯り・標識） */
import type { RGB } from './colors';
import { TAU } from './road';

export type Point = readonly [x: number, y: number, z: number];
/** 部品の座標（前が x・右が y・上が z）から、図の座標へ移す */
export type Place = (x: number, y: number, z: number) => Point;
/** 上から見た長方形 [x0, x1, y0, y1] */
export type Rect = readonly [x0: number, x1: number, y0: number, y1: number];

export const FLOATS = 9;

export const HERE: Place = (x, y, z) => [x, y, z];
/** 位置 (x, y) に、向き (hx, hy) で置く */
export const placed =
  (x: number, y: number, hx: number, hy: number): Place =>
  (a, b, z) => [x + hx * a - hy * b, y + hy * a + hx * b, z];

export class Mesh {
  readonly data: number[] = [];

  get count(): number {
    return this.data.length / FLOATS;
  }

  tri(p: Point, q: Point, r: Point, c: RGB, flat = false): void {
    let nx = 0,
      ny = 0,
      nz = 0;
    if (!flat) {
      const ux = q[0] - p[0],
        uy = q[1] - p[1],
        uz = q[2] - p[2],
        vx = r[0] - p[0],
        vy = r[1] - p[1],
        vz = r[2] - p[2];
      nx = uy * vz - uz * vy;
      ny = uz * vx - ux * vz;
      nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
    }
    for (const s of [p, q, r]) this.data.push(s[0], s[1], s[2], nx, ny, nz, c[0], c[1], c[2]);
  }

  quad(a: Point, b: Point, c: Point, d: Point, col: RGB, flat = false): void {
    this.tri(a, b, c, col, flat);
    this.tri(a, c, d, col, flat);
  }

  /** 高さ z0 の長方形 low と、高さ z1 の長方形 high をつなぐ立体。底は張らない */
  block(at: Place, z0: number, low: Rect, z1: number, high: Rect, top: RGB, side: RGB = top): void {
    const ring = ([x0, x1, y0, y1]: Rect, z: number): Point[] => [
        at(x0, y0, z),
        at(x1, y0, z),
        at(x1, y1, z),
        at(x0, y1, z),
      ],
      b = ring(low, z0),
      t = ring(high, z1);
    this.quad(t[0], t[1], t[2], t[3], top);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(b[i], b[j], t[j], t[i], side);
    }
  }

  box(at: Place, r: Rect, z0: number, z1: number, top: RGB, side: RGB = top): void {
    this.block(at, z0, r, z1, r, top, side);
  }

  /** 球。n は横、m は縦の分け方、tall は縦の伸び */
  ball(at: Place, x: number, y: number, z: number, r: number, c: RGB, n = 7, m = 5, tall = 1): void {
    const p = (i: number, j: number): Point => {
      const a = (i / n) * TAU,
        b = (j / m - 0.5) * Math.PI,
        w = r * Math.cos(b);
      return at(x + w * Math.cos(a), y + w * Math.sin(a), z + r * tall * Math.sin(b));
    };
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        if (j < m - 1) this.tri(p(i, j), p(i + 1, j + 1), p(i, j + 1), c);
        if (j > 0) this.tri(p(i, j), p(i + 1, j), p(i + 1, j + 1), c);
      }
  }

  /** 立てた円柱。上の半径 r1 を変えると円すいの台になる */
  post(at: Place, x: number, y: number, r0: number, z0: number, z1: number, c: RGB, n = 10, r1 = r0): void {
    const p = (i: number, r: number, z: number): Point =>
      at(x + r * Math.cos((i / n) * TAU), y + r * Math.sin((i / n) * TAU), z);
    for (let i = 0; i < n; i++) {
      this.quad(p(i, r0, z0), p(i + 1, r0, z0), p(i + 1, r1, z1), p(i, r1, z1), c);
      this.tri(at(x, y, z1), p(i, r1, z1), p(i + 1, r1, z1), c);
    }
  }
}
