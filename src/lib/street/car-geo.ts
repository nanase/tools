/** 車の形（car-mesh.ts）と、それを置く道や設備を組み立てる三角形の入れ物。ABS とカーブと緩和曲線が使う。頂点は 位置 3・法線 3・色 3・つや 1。つやが 10 以上は、地面の絵の番号 */
export type V3 = readonly [number, number, number];
export type RGB = readonly [number, number, number];
export const TAU = Math.PI * 2;
export const STRIDE = 10;
export const hex = (h: string): RGB => {
  const n = Number.parseInt(h.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
export const tone = (c: RGB, k: number): RGB => [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];
export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export class Geo {
  readonly d: number[] = [];
  gloss = 0.2;

  /** 頂点の数 */
  get count(): number {
    return this.d.length / STRIDE;
  }

  vert(p: V3, n: V3, c: RGB): void {
    this.d.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], this.gloss);
  }
  tri(a: V3, b: V3, c: V3, col: RGB, n: V3 = unit(cross(sub(b, a), sub(c, a)))): void {
    this.vert(a, n, col);
    this.vert(b, n, col);
    this.vert(c, n, col);
  }
  quad(a: V3, b: V3, c: V3, d: V3, col: RGB, n?: V3): void {
    this.tri(a, b, c, col, n);
    this.tri(a, c, d, col, n);
  }
  smooth(p: readonly V3[], n: readonly V3[], c: RGB): void {
    for (const i of [0, 1, 2, 0, 2, 3]) this.vert(p[i], n[i], c);
  }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: RGB, side: RGB = c): void {
    const ring = (z: number): V3[] => [
        [x0, y0, z],
        [x1, y0, z],
        [x1, y1, z],
        [x0, y1, z],
      ],
      b = ring(z0),
      t = ring(z1);
    this.quad(t[0], t[1], t[2], t[3], c);
    this.quad(b[3], b[2], b[1], b[0], side);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(b[i], b[j], t[j], t[i], side);
    }
  }

  /** y 軸のまわりに回した形。prof は [半径, y] の折れ線、n は回す向きの分け方 */
  lathe(prof: readonly (readonly [number, number])[], c: RGB, n: number): void {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [r0, y0] = prof[i],
        [r1, y1] = prof[i + 1],
        l = Math.hypot(r1 - r0, y1 - y0) || 1,
        nr = (y1 - y0) / l,
        ny = -(r1 - r0) / l,
        at = (r: number, y: number, a: number): V3 => [r * Math.cos(a), y, r * Math.sin(a)];
      for (let k = 0; k < n; k++) {
        const u = (k / n) * TAU,
          v = ((k + 1) / n) * TAU,
          p = at(nr, ny, u),
          q = at(nr, ny, v);
        this.smooth([at(r0, y0, u), at(r0, y0, v), at(r1, y1, v), at(r1, y1, u)], [p, q, q, p], c);
      }
    }
  }

  /** a から b への丸棒。両端をふさぐ */
  rod(a: V3, b: V3, r: number, c: RGB, n = 18, r1 = r): void {
    const t = unit(sub(b, a)),
      u = unit(cross(t, Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])),
      w = cross(t, u),
      dir = (k: number): V3 => {
        const q = (k / n) * TAU;
        return [0, 1, 2].map((j) => u[j] * Math.cos(q) + w[j] * Math.sin(q)) as unknown as V3;
      },
      on = (o: V3, m: V3, k: number): V3 => [o[0] + m[0] * k, o[1] + m[1] * k, o[2] + m[2] * k],
      back: V3 = [-t[0], -t[1], -t[2]];
    for (let k = 0; k < n; k++) {
      const p = dir(k),
        q = dir(k + 1);
      this.smooth([on(a, p, r), on(a, q, r), on(b, q, r1), on(b, p, r1)], [p, q, q, p], c);
      this.tri(b, on(b, p, r1), on(b, q, r1), c, t);
      this.tri(a, on(a, q, r), on(a, p, r), c, back);
    }
  }
  ball(x: number, y: number, z: number, r: number, c: RGB, n = 20): void {
    const m = n / 2,
      at = (i: number, j: number): V3 => {
        const a = (i / n) * TAU,
          b = (j / m - 0.5) * Math.PI;
        return [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)];
      },
      on = (q: V3): V3 => [x + q[0] * r, y + q[1] * r, z + q[2] * r];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        this.smooth(q.map(on), q, c);
      }
  }
}
