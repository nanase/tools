/** 光の線と粒を溜める。1 頂点は 位置 3・面の中の座標 2・色 4・種類 1 */
export type Col = readonly [number, number, number, number];
export const LINE = 0,
  DOT = 1,
  RING = 2,
  FILL = 3;

export class Ink {
  v = new Float32Array(10 * 6 * 4000);
  n = 0;
  constructor(
    public w = 1,
    public h = 1,
  ) {}
  clear(): void {
    this.n = 0;
  }
  private put(x: number, y: number, z: number, s: number, t: number, c: Col, k: number): void {
    if (this.n + 10 > this.v.length) {
      const b = new Float32Array(this.v.length * 2);
      b.set(this.v);
      this.v = b;
    }
    this.v.set([x, y, z, s, t, c[0], c[1], c[2], c[3], k], this.n);
    this.n += 10;
  }
  /** a から b への線。幅は画素 */
  line(a: readonly number[], b: readonly number[], w: number, ca: Col, cb: Col = ca): void {
    const dx = (b[0] - a[0]) * this.w,
      dy = (b[1] - a[1]) * this.h,
      l = Math.hypot(dx, dy) || 1,
      nx = (-dy / l) * (w / this.w) * 2,
      ny = (dx / l) * (w / this.h) * 2,
      P = [
        [a, -1, ca],
        [b, -1, cb],
        [b, 1, cb],
        [a, -1, ca],
        [b, 1, cb],
        [a, 1, ca],
      ] as const;
    for (const [p, s, c] of P) this.put(p[0] + nx * s, p[1] + ny * s, p[2], s, 0, c, LINE);
  }
  /** 半径 r 画素の点か輪 */
  spot(p: readonly number[], r: number, c: Col, k: number = DOT): void {
    const x = (2 * r) / this.w,
      y = (2 * r) / this.h;
    for (const [s, t] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ])
      this.put(p[0] + s * x, p[1] + t * y, p[2], s, t, c, k);
  }
  /** 塗った三角 */
  tri(a: readonly number[], b: readonly number[], c: readonly number[], col: Col): void {
    for (const p of [a, b, c]) this.put(p[0], p[1], p[2], 0, 0, col, FILL);
  }
}
