/** 視点。渡した点がすべて画面に収まる距離と向きの中心を探す。ドラッグで少し回せる */
import { add, clamp, look, type M4, mmul, mul, persp, type V3 } from './math';

/** 縦の画角 [rad] */
const FOV = 0.42;
export type Pad = readonly [top: number, right: number, bottom: number, left: number];

export class Camera {
  yaw = 0.16;
  pitch = 0.26;
  /** ドラッグで回した分 [rad] */
  turn = 0;
  tilt = 0;
  /** 図のまわりに空ける幅 [px] */
  pad: Pad = [8, 8, 8, 8];
  eye: V3 = [0, 0, 60];
  view: M4 = look([0, 0, 60], [0, 0, 0]);
  /** 視点の座標へ移して投影するまでの行列 */
  vp: M4 = this.view;
  private w = 1;
  private h = 1;

  /** 向きを変える。変えられる幅は狭い */
  rotate(turn: number, tilt: number): void {
    this.turn = clamp(this.turn + turn, -0.5, 0.5);
    this.tilt = clamp(this.tilt + tilt, -0.1, 0.5);
  }

  /** w × h [px] の画面に、点 pts を収める */
  fit(pts: readonly V3[], w: number, h: number): void {
    this.w = w;
    this.h = h;
    const y = this.yaw + this.turn,
      p = clamp(this.pitch + this.tilt, 0.08, 1.2),
      dir: V3 = [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)],
      [top, right, bottom, left] = this.pad,
      wide = w - left - right,
      high = h - top - bottom;
    let at = mul(
        pts.reduce((a, b) => add(a, b), [0, 0, 0] as V3),
        1 / pts.length,
      ),
      d = 60;
    /* 映った範囲の中心と大きさを見て、中心と距離を直すのを繰り返す */
    for (let k = 0; k < 14; k++) {
      this.aim(at, dir, d);
      const q = pts.map((a) => this.project(a)),
        x0 = Math.min(...q.map((a) => a[0])),
        x1 = Math.max(...q.map((a) => a[0])),
        y0 = Math.min(...q.map((a) => a[1])),
        y1 = Math.max(...q.map((a) => a[1])),
        px = (2 * d * Math.tan(FOV / 2)) / h,
        ex = (x0 + x1) / 2 - (left + wide / 2),
        ey = (y0 + y1) / 2 - (top + high / 2),
        v = this.view;
      at = add(at, add(mul([v[0], v[4], v[8]], ex * px), mul([v[1], v[5], v[9]], -ey * px)));
      d *= 1 + (Math.max((x1 - x0) / wide, (y1 - y0) / high) - 1) * 0.85;
    }
    this.aim(at, dir, d);
  }
  private aim(at: V3, dir: V3, d: number): void {
    this.eye = add(at, mul(dir, d));
    this.view = look(this.eye, at);
    this.vp = mmul(persp(FOV, this.w / this.h, 1, 400), this.view);
  }

  /** 画面のどこに映るか [px] */
  project([x, y, z]: V3): [x: number, y: number] {
    const m = this.vp,
      row = (i: number): number => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i],
      w = row(3);
    return [((1 + row(0) / w) / 2) * this.w, ((1 - row(1) / w) / 2) * this.h];
  }
}
