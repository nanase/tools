/** 色の番号で描く小さな画布。輪郭をぼかさないので、描いた絵の色はパレットの色だけになる */
export type Rgba = readonly [number, number, number, number];
export type Pt = readonly [number, number];

export class Ink {
  readonly px: Uint8Array;
  constructor(
    readonly w: number,
    readonly h: number,
    readonly pal: readonly Rgba[],
  ) {
    this.px = new Uint8Array(w * h);
  }
  dot(x: number, y: number, c: number): void {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = c;
  }
  rect(x: number, y: number, w: number, h: number, c: number): void {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.dot(i, j, c);
  }
  /** 範囲の画素ごとに色を決める。負の値は塗らない */
  shade(x0: number, y0: number, x1: number, y1: number, f: (x: number, y: number, now: number) => number): void {
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(this.h, y1); y++)
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(this.w, x1); x++) {
        const c = f(x + 0.5, y + 0.5, this.px[y * this.w + x]);
        if (c >= 0) this.px[y * this.w + x] = c;
      }
  }
  /** 多角形（画素の中心が内側なら塗る） */
  poly(p: readonly Pt[], c: number | ((x: number, y: number, now: number) => number)): void {
    const xs = p.map((q) => q[0]),
      ys = p.map((q) => q[1]);
    this.shade(Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1, (x, y, now) => {
      let on = false;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const [ax, ay] = p[i],
          [bx, by] = p[j];
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) on = !on;
      }
      return on ? (typeof c === 'number' ? c : c(x, y, now)) : -1;
    });
  }
  ell(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    c: number | ((x: number, y: number, now: number) => number),
  ): void {
    this.shade(cx - rx - 1, cy - ry - 1, cx + rx + 1, cy + ry + 1, (x, y, now) =>
      ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1 ? (typeof c === 'number' ? c : c(x, y, now)) : -1,
    );
  }
  /** 太さのある線 */
  line(ax: number, ay: number, bx: number, by: number, t: number, c: number): void {
    const l = Math.hypot(bx - ax, by - ay) || 1,
      nx = (-(by - ay) / l) * (t / 2),
      ny = ((bx - ax) / l) * (t / 2);
    this.poly(
      [
        [ax + nx, ay + ny],
        [bx + nx, by + ny],
        [bx - nx, by - ny],
        [ax - nx, ay - ny],
      ],
      c,
    );
  }
  rgba(): Uint8ClampedArray {
    const d = new Uint8ClampedArray(this.px.length * 4);
    this.px.forEach((c, i) => {
      d.set(this.pal[c], i * 4);
    });
    return d;
  }
}
