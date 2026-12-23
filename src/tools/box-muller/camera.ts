/** 山を見る視点。真上から見るときは、奥の壁を外へ倒し、遠くから見て床の目盛りと山をそろえる */

export type P3 = readonly [x: number, y: number, z: number];
export type P4 = readonly [number, number, number, number];
/** 向き [rad]。az は回り込む角度（0 で手前が y の負の側）、el は見下ろす角度 */
export interface Pose {
  az: number;
  el: number;
}
export const TILT: Readonly<Pose> = { az: -0.62, el: 0.5 };
export const TOP_EL = Math.PI / 2 - 1e-4;
/** 壁を立てる高さと、床の端から離す量 */
export const WALL = 0.84,
  GAP = 1.02;

export class Camera {
  readonly pose: Pose = { ...TILT };
  /** 描く面の大きさ [px] */
  w = 1;
  h = 1;
  eye: P3 = [0, 0, 1];
  /** 壁を外へ倒す割合（真上から見るとき 1） */
  fold = 0;
  /** 壁を立てる側（奥になる側） */
  sideX = 1;
  sideY = 1;
  /** 世界の座標 → クリップ座標（列ごと） */
  matrix = new Float32Array(16);

  place(w: number, h: number): void {
    this.w = w;
    this.h = h;
    const { az, el } = this.pose,
      u = Math.min(1, Math.max(0, (el - 1.02) / 0.5)),
      fold = u * u * (3 - 2 * u);
    this.fold = fold;
    this.sideY = fold > 0.5 || Math.cos(az) >= 0 ? 1 : -1;
    this.sideX = fold > 0.5 || Math.sin(az) <= 0 ? 1 : -1;
    const dist = 5.2 * (1 + 40 * fold * fold),
      span = (1.3 + 0.4 * fold) * Math.max(1, (1.24 * h) / w),
      f = dist / span,
      look: P3 = [0.3 * fold, 0.36 * fold, 0.3 * (1 - fold)],
      ce = Math.cos(el),
      se = Math.sin(el),
      sa = Math.sin(az),
      ca = Math.cos(az),
      back: P3 = [sa * ce, -ca * ce, se],
      eye: P3 = [look[0] + back[0] * dist, look[1] + back[1] * dist, look[2] + back[2] * dist];
    this.eye = eye;
    const row = (v: P3, k: number): P4 => [
        v[0] * k,
        v[1] * k,
        v[2] * k,
        -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]) * k,
      ],
      right = row([ca, sa, 0], (f * h) / w),
      up = row([-sa * se, ca * se, ce], f),
      deep = row([-back[0], -back[1], -back[2]], 1),
      near = dist - 4.2,
      far = dist + 6.8;
    for (let i = 0; i < 4; i++) {
      this.matrix[i * 4] = right[i];
      this.matrix[i * 4 + 1] = up[i];
      this.matrix[i * 4 + 2] = (deep[i] * (far + near) - (i === 3 ? 2 * far * near : 0)) / (far - near);
      this.matrix[i * 4 + 3] = deep[i];
    }
  }

  clip([x, y, z]: P3): P4 {
    const m = this.matrix,
      at = (i: number): number => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i];
    return [at(0), at(1), at(2), at(3)];
  }

  /** 画面の座標 [px] */
  screen(p: P3): [number, number] {
    const c = this.clip(p);
    return [((c[0] / c[3] + 1) / 2) * this.w, ((1 - c[1] / c[3]) / 2) * this.h];
  }

  /** 真上から見ているとき、画面の座標の下にある床の座標 */
  floor(px: number, py: number): [number, number] {
    const [x0, y0] = this.screen([0, 0, 0]),
      k = this.screen([1, 0, 0])[0] - x0;
    return [(px - x0) / k, (y0 - py) / k];
  }

  /** 壁の上の点。axis 0 は x の分布の壁、1 は y の分布の壁。t は −1〜1、v は高さ */
  wall(axis: 0 | 1, t: number, v: number): P3 {
    const a = (this.fold * Math.PI) / 2,
      out = GAP + v * Math.sin(a),
      z = v * Math.cos(a);
    return axis ? [this.sideX * out, t, z] : [t, this.sideY * out, z];
  }
}
