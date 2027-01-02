/** 電球を見るカメラ。描画（view.ts）と、図の上の名前の位置（marks.ts）が同じものを使う */
import { cross, dot, unit, type V3 } from '@lib/gfx/rods';

/** a + b·k */
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** 縦の画角 [rad] */
const FOV = 0.52;
/** 画角から決まる焦点距離。画面の高さの半分を 1 とする */
export const FOCAL = 1 / Math.tan(FOV / 2);

export interface Pose {
  /** 見る点 [mm] と、そこまでの距離 [mm] */
  to: V3;
  dist: number;
  /** 向き [rad] */
  yaw: number;
  pitch: number;
}
/** 幅 w・高さ h [mm] を、縦横の比が aspect の図に収める距離 [mm] */
export const reach = (w: number, h: number, aspect: number): number => Math.max(h / 2, w / 2 / aspect) * FOCAL;

export class Camera {
  /** 図の大きさ [px] */
  w = 1;
  h = 1;
  /** 世界から画面への行列（列優先） */
  readonly m = new Float32Array(16);
  eye: V3 = [0, 0, 1];
  /** 右・上・手前の向き */
  axes: [V3, V3, V3] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  /** shift は見る点を置く位置（図の中央が 0、端が ±1）、depth は見る点より奥で描く長さ [mm] */
  aim(pose: Pose, w: number, h: number, shift: readonly [number, number], depth: number): void {
    this.w = w;
    this.h = h;
    const c = Math.cos(pose.pitch);
    const z: V3 = [Math.sin(pose.yaw) * c, Math.sin(pose.pitch), Math.cos(pose.yaw) * c];
    const x = unit(cross([0, 1, 0], z));
    const y = cross(z, x);
    const eye = add(pose.to, z, pose.dist);
    this.eye = eye;
    this.axes = [x, y, z];
    const near = pose.dist * 0.04;
    const far = pose.dist + depth;
    const back: V3 = [-dot(x, eye), -dot(y, eye), -dot(z, eye)];
    for (let i = 0; i < 4; i++) {
      const [p, q, r] = i < 3 ? [x[i], y[i], z[i]] : back;
      this.m[i * 4] = (FOCAL / (w / h)) * p - shift[0] * r;
      this.m[i * 4 + 1] = FOCAL * q - shift[1] * r;
      this.m[i * 4 + 2] = (-(far + near) * r - (i < 3 ? 0 : 2 * far * near)) / (far - near);
      this.m[i * 4 + 3] = -r;
    }
  }
  /** 図の上の位置 [px] */
  px(p: V3): [number, number] {
    const { m } = this;
    const row = (i: number): number => m[i] * p[0] + m[i + 4] * p[1] + m[i + 8] * p[2] + m[i + 12];
    const w = row(3);
    return [((row(0) / w) * 0.5 + 0.5) * this.w, (0.5 - (row(1) / w) * 0.5) * this.h];
  }
  /** 点 p のあたりの、1 mm の長さ [px] */
  scale(p: V3): number {
    return (this.h * FOCAL) / 2 / Math.hypot(...add(p, this.eye, -1));
  }
}
