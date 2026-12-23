/** 立体の図の視点。目標へなめらかに寄せ、行列と、場所から画面への写しを作る */

/** 画角の半分の正接。縦の画角は 26° */
export const TAN = Math.tan((13 * Math.PI) / 180);
/** 左右の向き [rad]。少し斜めから見る */
const YAW = 0.1;
const FAR = 900;

export interface Aim {
  /** 見る点 [m] */
  x: number;
  y: number;
  z: number;
  /** 見る点までの距離 [m] */
  dist: number;
  /** 見下ろす角度 [rad] */
  pitch: number;
}
type V3 = readonly [number, number, number];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class Camera {
  aim: Aim | null = null;
  /** 列の順の 4×4 行列 */
  readonly matrix = new Float32Array(16);
  eye: V3 = [0, 0, 0];
  forward: V3 = [0, 1, 0];
  right: V3 = [1, 0, 0];
  up: V3 = [0, 0, 1];

  /** 目標へ k（0〜1）だけ寄せる。初めは目標から始める。まだ動いていれば true */
  toward(to: Aim, k: number): boolean {
    if (!this.aim) {
      this.aim = { ...to };
      return true;
    }
    let far = 0;
    for (const key of ['x', 'y', 'z', 'dist', 'pitch'] as const) {
      const d = to[key] - this.aim[key];
      far = Math.max(far, Math.abs(d));
      this.aim[key] += d * k;
    }
    return far > 0.002;
  }

  /** 画面の縦横の比 asp で行列を作り直す */
  update(asp: number): void {
    if (!this.aim) return;
    const { x, y, z, dist, pitch } = this.aim,
      f = 1 / TAN,
      cy = Math.cos(YAW),
      sy = Math.sin(YAW),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch),
      F: V3 = [sy * cp, cy * cp, -sp],
      R: V3 = [cy, -sy, 0],
      U: V3 = [sy * sp, cy * sp, cp],
      E: V3 = [x - F[0] * dist, y - F[1] * dist, z - F[2] * dist],
      near = Math.max(0.5, dist * 0.05),
      a = (FAR + near) / (FAR - near),
      m = this.matrix;
    for (let i = 0; i < 3; i++) {
      m[i * 4] = (R[i] * f) / asp;
      m[i * 4 + 1] = U[i] * f;
      m[i * 4 + 2] = F[i] * a;
      m[i * 4 + 3] = F[i];
    }
    m[12] = (-dot(R, E) * f) / asp;
    m[13] = -dot(U, E) * f;
    m[14] = -dot(F, E) * a - (2 * FAR * near) / (FAR - near);
    m[15] = -dot(F, E);
    this.eye = E;
    this.forward = F;
    this.right = R;
    this.up = U;
  }

  /** 切り口の面の上の点（x と深さ）を、画面の割合（左上が 0、右下が 1）にする */
  project(x: number, depth: number): [number, number] {
    const m = this.matrix,
      z = -depth,
      w = m[3] * x + m[11] * z + m[15];
    return [((m[0] * x + m[8] * z + m[12]) / w) * 0.5 + 0.5, 0.5 - ((m[1] * x + m[9] * z + m[13]) / w) * 0.5];
  }
}
