/**
 * 立体の図の座標と視点。x は道の右向き、y は手前（聞き手の側）、z は上。
 * 長さの単位は図の端までの 1/UNITS で、図の縮尺が変わっても乗り物や人の見かけの大きさを保つ
 */
export type V3 = [x: number, y: number, z: number];

/** 道の中央から図の端までの長さ */
export const UNITS = 55;

/** 注視点 at を、道の手前（az = 0）・仰角 el [rad] の向きの距離 d から見る。fov は縦の画角 [rad] */
export interface Shot {
  az: number;
  el: number;
  d: number;
  fov: number;
  at: V3;
}

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class Camera {
  /** 図の大きさ [CSS px] */
  w = 1;
  h = 1;
  /** 視点の位置と、右・上・前の向き */
  eye: V3 = [0, 0, 0];
  right: V3 = [1, 0, 0];
  up: V3 = [0, 0, 1];
  front: V3 = [0, -1, 0];
  /** 画角から決まる倍率（縦） */
  zoom = 1;

  aim(s: Shot, w: number, h: number): void {
    const ce = Math.cos(s.el),
      se = Math.sin(s.el),
      ca = Math.cos(s.az),
      sa = Math.sin(s.az);
    this.w = w;
    this.h = h;
    this.zoom = 1 / Math.tan(s.fov / 2);
    this.eye = [s.at[0] + s.d * ce * sa, s.at[1] + s.d * ce * ca, s.at[2] + s.d * se];
    this.right = [ca, -sa, 0];
    this.up = [-se * sa, -se * ca, ce];
    this.front = [-ce * sa, -ce * ca, -se];
  }

  get aspect(): number {
    return this.w / this.h;
  }

  /** 点を図の px にする。scale は長さ 1 の見かけの px で、視点の後ろの点では 0 */
  project(p: V3): { x: number; y: number; scale: number } {
    const d: V3 = [p[0] - this.eye[0], p[1] - this.eye[1], p[2] - this.eye[2]],
      depth = dot(d, this.front);
    if (depth < 0.5) return { x: -9999, y: -9999, scale: 0 };
    const k = (this.zoom * this.h) / 2 / depth;
    return { x: this.w / 2 + dot(d, this.right) * k, y: this.h / 2 - dot(d, this.up) * k, scale: k };
  }

  /** 視点から見た点の向き。side は右が正、ahead は前が正 */
  bearing(p: V3): { side: number; ahead: number } {
    const d: V3 = [p[0] - this.eye[0], p[1] - this.eye[1], p[2] - this.eye[2]];
    return { side: dot(d, this.right), ahead: dot(d, this.front) };
  }

  /** 図の px の下にある地面の点。空なら null */
  ground(x: number, y: number): [x: number, y: number] | null {
    const k = 2 / this.zoom / this.h,
      a = (x - this.w / 2) * k,
      b = (this.h / 2 - y) * k,
      d = this.front.map((v, i) => v + this.right[i] * a + this.up[i] * b);
    if (d[2] > -0.012) return null;
    const t = -this.eye[2] / d[2];
    return [this.eye[0] + d[0] * t, this.eye[1] + d[1] * t];
  }
}
