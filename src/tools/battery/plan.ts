/** 図の部品の置き場所と、電子が通る導線の道 */
import type { Desk } from './desk';
import type { XY } from './micro';
import type { P3 } from './solid';
import type { Cam } from './view';

/** 画面の中の位置。広さは w × top で、その下の bottom までが極と電解質の図 */
export interface Plan {
  w: number;
  top: number;
  bottom: number;
  wide: boolean;
  /** 左右の導線の位置 */
  xl: number;
  xr: number;
  /** 回路の奥の導線の高さ */
  y: number;
  sw: number;
  lamp: number;
  amp: number;
  volt: XY;
  vw: number;
  vh: number;
  aw: number;
  ah: number;
  cell: XY;
  k: number;
}
export const WIDE: Plan = {
  w: 1000,
  top: 276,
  bottom: 576,
  wide: true,
  xl: 125,
  xr: 875,
  y: 138,
  sw: 285,
  lamp: 500,
  amp: 706,
  volt: [692, 205],
  vw: 244,
  vh: 86,
  aw: 122,
  ah: 58,
  cell: [345, 234],
  k: 0.72,
};
export const SLIM: Plan = {
  w: 480,
  top: 380,
  bottom: 664,
  wide: false,
  xl: 67,
  xr: 413,
  y: 128,
  sw: 132,
  lamp: 240,
  amp: 346,
  volt: [240, 199],
  vw: 292,
  vh: 92,
  aw: 112,
  ah: 60,
  cell: [240, 330],
  k: 0.76,
};
export class Lane {
  readonly pts: XY[];
  private readonly at: number[] = [0];
  constructor(ps: readonly XY[], top: number) {
    this.pts = ps
      .filter((p, i) => p[1] <= top + 4 || i === 0 || i === ps.length - 1)
      .map((p) => [p[0], Math.min(p[1], top + 6)]);
    for (let i = 1; i < this.pts.length; i++) {
      const [a, b] = [this.pts[i - 1], this.pts[i]];
      this.at.push(this.at[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
  }
  get length(): number {
    return this.at[this.at.length - 1];
  }
  /** 負極の側から s だけ進んだ点 */
  point(s: number): XY {
    let i = 1;
    while (i < this.at.length - 1 && this.at[i] < s) i++;
    const f = Math.max(0, Math.min(1, (s - this.at[i - 1]) / (this.at[i] - this.at[i - 1] || 1)));
    const [a, b] = [this.pts[i - 1], this.pts[i]];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }
  /** p にいちばん近い点の位置。from〜to の間だけを探す */
  nearest(p: XY, from = 0, to = this.length): number {
    let best = from;
    let min = Number.POSITIVE_INFINITY;
    for (let s = from; s <= to; s += 4) {
      const q = this.point(s);
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d >= min) continue;
      min = d;
      best = s;
    }
    return best;
  }
}
export type Rect = [number, number, number, number];
/** 机の上の部品を、図の中の位置に直したもの */
export interface Spots {
  lane: Lane;
  sw: XY;
  lamp: XY;
  /** フィラメントの両端 */
  wire: [XY, XY];
  mark: XY;
  amp: Rect;
  volt: Rect;
  box: Rect;
}
export function spotsOf(cam: Cam, p: Plan, d: Desk): Spots {
  const at = (q: P3): XY => {
    const v = cam.proj(q);
    return [v[0] * p.w, v[1] * p.top];
  };
  const rect = ([a, b]: [P3, P3]): Rect => {
    const [u, v] = [at(a), at(b)];
    return [u[0], u[1], v[0] - u[0], v[1] - u[1]];
  };
  const off = (x: number): P3 => [d.lamp[0] + x, d.lamp[1] + 0.02, d.lamp[2]];
  return {
    lane: new Lane(d.lane.map(at), p.top),
    sw: at(d.sw),
    lamp: at(d.lamp),
    wire: [at(off(-0.17)), at(off(0.17))],
    mark: at(d.mark),
    amp: rect(d.amp),
    volt: rect(d.volt),
    box: rect(d.box),
  };
}
