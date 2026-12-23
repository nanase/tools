/** 立体の図の見方。斜め上から弱い遠近で見下ろし、左右は画面の横と平行に保つ（ドラッグの向きを平面の図とそろえる） */

export interface Fit {
  /** 収める範囲 [x0, x1, y0, y1] [m] と、奥の端の高さ [m] */
  view: readonly [number, number, number, number];
  tall: number;
}
/** 見下ろす角度 */
const EL = (52 * Math.PI) / 180;
const SE = Math.sin(EL),
  CE = Math.cos(EL);

export class Camera {
  /** clip 座標への行列（列ごと） */
  readonly mat = new Float32Array(16);
  /** 中央での 1 m の長さ [px] */
  k = 1;
  private w = 1;
  private h = 1;
  private ox = 0;
  private oy = 0;
  private dist = 1;
  private focal = 1;
  private ty = 0;

  /** 幅 w に合わせたときの、図の高さ [px]。奥に細長い場所では、幅の 2.2 倍で止める */
  static height(w: number, f: Fit): number {
    const [x0, x1, y0, y1] = f.view;
    return Math.min(2.2, ((y1 - y0) * SE * 1.02 + f.tall * CE) / (x1 - x0)) * w;
  }

  set(w: number, h: number, f: Fit): void {
    this.w = w;
    this.h = h;
    const [x0, x1, y0, y1] = f.view,
      m = this.mat;
    /* 高さにも合わせて離れる。近すぎると、手前の端が目の後ろへ回る */
    this.focal = 3.3 * Math.max(w, h, 420);
    this.ty = (y0 + y1) / 2;
    this.ox = w / 2;
    this.oy = h / 2;
    this.dist = (this.focal * (x1 - x0)) / w;
    const pts: [number, number, number][] = [];
    for (const x of [x0, x1]) pts.push([x, y0, 0], [x, y1, 0], [x, y1, f.tall], [x, y0, 0]);
    for (let i = 0; i < 14; i++) {
      let a = 1e9,
        b = -1e9,
        c = 1e9,
        d = -1e9;
      for (const p of pts) {
        const [px, py] = this.at(...p);
        a = Math.min(a, px);
        b = Math.max(b, px);
        c = Math.min(c, py);
        d = Math.max(d, py);
      }
      this.dist *= Math.max((b - a) / w, (d - c) / h);
      this.oy += h / 2 - (c + d) / 2;
    }
    this.k = this.focal / this.dist;
    /* 行列: 横・縦・奥行き */
    const F = this.focal,
      n = this.dist * 0.25,
      far = this.dist * 4,
      row = (i: number, a: number, b: number, c: number, d: number): void => {
        m[i] = a;
        m[i + 4] = b;
        m[i + 8] = c;
        m[i + 12] = d;
      },
      /* 奥行き zf = y·CE − z·SE + e、縦 yu = y·SE + z·CE + g */
      e = this.dist - this.ty * CE,
      g = -this.ty * SE,
      sx = (2 * this.ox) / w - 1,
      sy = 1 - (2 * this.oy) / h,
      A = (far + n) / (far - n),
      B = (-2 * far * n) / (far - n);
    row(0, (2 * F) / w, sx * CE, -sx * SE, sx * e);
    row(1, 0, ((2 * F) / h) * SE + sy * CE, ((2 * F) / h) * CE - sy * SE, ((2 * F) / h) * g + sy * e);
    row(2, 0, A * CE, -A * SE, A * e + B);
    row(3, 0, CE, -SE, e);
  }

  /** 場所の座標 [m]（床が z = 0）を画面の px へ */
  at(x: number, y: number, z = 0): [number, number] {
    const dy = y - this.ty,
      s = this.focal / (this.dist + dy * CE - z * SE);
    return [this.ox + x * s, this.oy - (dy * SE + z * CE) * s];
  }
  /** 画面の px から床の上の座標へ */
  ground(px: number, py: number): [number, number] {
    const v = (this.oy - py) / this.focal,
      dy = (v * this.dist) / Math.max(0.05, SE - v * CE),
      s = this.focal / (this.dist + dy * CE);
    return [(px - this.ox) / s, dy + this.ty];
  }
  /** 画面に入る床の範囲 [x0, x1, y0, y1] */
  area(): [number, number, number, number] {
    const a = this.ground(0, this.h),
      b = this.ground(this.w, this.h),
      c = this.ground(0, 0),
      d = this.ground(this.w, 0);
    return [Math.min(a[0], c[0]), Math.max(b[0], d[0]), a[1], c[1]];
  }
}
