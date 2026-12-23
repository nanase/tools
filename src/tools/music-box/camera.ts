/** 立体の図の視点と、画面の点が指す歯・円筒の位置 */
import { clamp } from '@lib/num/clamp';
import { frac } from './machine';
import { CYL, lenOf, PITCH, REL, TIPZ, toothX } from './shapes';
import { look, type M4, mul, norm, type P3, persp } from './solid';
import { COUNT, type Work } from './work';

const TAU = Math.PI * 2;
interface Pose {
  yaw: number;
  pitch: number;
  dist: number;
  to: P3;
  /** これより縦長の画面では、離れて左右を切らない（幅 / 高さ） */
  wide: number;
}
export type Spot = 'all' | 'comb' | 'fan';
const SPOTS: Record<Spot, Pose> = {
  all: { yaw: -0.38, pitch: 0.62, dist: 168, to: [-1.5, 4.6, 2.4], wide: 1.38 },
  comb: { yaw: -0.62, pitch: 0.42, dist: 66, to: [9, 11.3, 6.4], wide: 1.9 },
  fan: { yaw: -0.5, pitch: 0.3, dist: 66, to: [-12, 11.5, 7], wide: 1.38 },
};
/** 視野の半分の角度 [rad] */
const HALF = 0.2;
/** 選んだ場所へ寄るのにかける時間 [s] */
const GLIDE = 2;

export class Camera {
  w = 0;
  h = 0;
  vp: M4 = new Float32Array(16);
  eye: P3 = [0, 0, 100];
  yaw = SPOTS.all.yaw;
  pitch = SPOTS.all.pitch;
  private dist = SPOTS.all.dist;
  private to = SPOTS.all.to;
  private wide = SPOTS.all.wide;
  private goal = SPOTS.all;
  private left = 0;

  /** 視点が動いている途中か */
  moving(): boolean {
    return this.left > 0;
  }
  go(s: Spot): void {
    this.goal = SPOTS[s];
    this.left = GLIDE;
  }
  /** 手で向きを変える */
  turn(yaw: number, pitch: number): void {
    this.left = 0;
    this.yaw = clamp(yaw, -2.2, 2.2);
    this.pitch = clamp(pitch, 0.08, 1.45);
  }
  zoom(f: number): void {
    this.left = 0;
    this.dist = clamp(this.dist * f, 40, 240);
  }
  /** 選んだ場所へ寄る。at は、すぐに移るとき */
  glide(dt: number, at: boolean): void {
    if (this.left <= 0) return;
    this.left = at ? 0 : this.left - dt;
    const e = this.left > 0 ? 1 - Math.exp(-dt * 6) : 1,
      { goal } = this,
      near = (a: number, b: number): number => a + (b - a) * e;
    this.yaw = near(this.yaw, goal.yaw);
    this.pitch = near(this.pitch, goal.pitch);
    this.dist = near(this.dist, goal.dist);
    this.wide = near(this.wide, goal.wide);
    this.to = [near(this.to[0], goal.to[0]), near(this.to[1], goal.to[1]), near(this.to[2], goal.to[2])];
  }
  /** 描く前に、画面の大きさと向きから行列を作る */
  fit(w: number, h: number): void {
    this.w = w;
    this.h = h;
    const { to, yaw, pitch } = this,
      r = this.dist * Math.max(1, this.wide / (w / h)),
      c = Math.cos(pitch);
    this.eye = [to[0] + r * c * Math.sin(yaw), to[1] + r * Math.sin(pitch), to[2] + r * c * Math.cos(yaw)];
    this.vp = mul(persp(1 / Math.tan(HALF), w / h, 8, 700), look(this.eye, to));
  }
  project(p: P3): [x: number, y: number] {
    const { vp } = this,
      q = [0, 1, 3].map((i) => vp[i] * p[0] + vp[4 + i] * p[1] + vp[8 + i] * p[2] + vp[12 + i]);
    return [((q[0] / q[2] + 1) * this.w) / 2, ((1 - q[1] / q[2]) * this.h) / 2];
  }
  /** 画面の点を通る視線の向き */
  private ray(x: number, y: number): P3 {
    const { eye, to, w, h } = this,
      f = norm([to[0] - eye[0], to[1] - eye[1], to[2] - eye[2]]),
      r = norm([-f[2], 0, f[0]]),
      up: P3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]],
      t = Math.tan(HALF),
      a = ((2 * x) / w - 1) * t * (w / h),
      b = (1 - (2 * y) / h) * t,
      at = (i: 0 | 1 | 2): number => f[i] + r[i] * a + up[i] * b;
    return [at(0), at(1), at(2)];
  }
  /** 画面の点が、歯の上の面の高さで指す所 [x, z]。面より上を向いていれば null */
  private onComb(dir: P3): [x: number, z: number, far: number] | null {
    const { eye } = this,
      s = (CYL.y + 0.2 - eye[1]) / dir[1];
    return s > 0 ? [eye[0] + dir[0] * s, eye[2] + dir[2] * s, s] : null;
  }
  /** 画面の点が指す歯。なければ −1 */
  toothAt(x: number, y: number, d: Work, thick: number): number {
    const c = this.onComb(this.ray(x, y));
    if (!c) return -1;
    const k = Math.floor((c[0] - toothX(0)) / PITCH + 0.5);
    return k >= 0 && k < COUNT && c[1] > TIPZ - 0.8 && c[1] < TIPZ + lenOf(d.teeth[k], thick) + 0.5 ? k : -1;
  }
  /** 画面の点が指す、円筒の歯の列と位置 [周]。円筒に当たらなければ null。u は円筒の回った数 */
  drumAt(x: number, y: number, u: number): [k: number, u: number] | null {
    const { eye } = this,
      dir = this.ray(x, y),
      oy = eye[1] - CYL.y,
      oz = eye[2] - CYL.z,
      a = dir[1] ** 2 + dir[2] ** 2,
      b = oy * dir[1] + oz * dir[2],
      q = b * b - a * (oy * oy + oz * oz - CYL.r ** 2);
    if (q < 0) return null;
    const s = (-b - Math.sqrt(q)) / a,
      k = Math.floor((eye[0] + dir[0] * s - toothX(0)) / PITCH + 0.5);
    if (s < 0 || k < 0 || k >= COUNT) return null;
    /* 歯が手前にあれば、歯を指している */
    const c = this.onComb(dir);
    if (c && c[2] < s && c[1] > TIPZ) return null;
    return [k, frac(u + (REL - Math.atan2(oy + dir[1] * s, oz + dir[2] * s)) / TAU)];
  }
  /** 円筒の位置 p [周] にあるピンの先の、画面での位置 */
  pinTip(k: number, p: number, u: number): [x: number, y: number] {
    const a = REL + TAU * (u - p);
    return this.project([toothX(k), CYL.y + CYL.tip * Math.sin(a), CYL.z + CYL.tip * Math.cos(a)]);
  }
}
