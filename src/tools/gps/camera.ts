/** カメラ。位置は地球に固定した座標 [m]、向きは 3 本の軸で持つ */
import { add, cross, dot, len, scale, sub, unit, type V3 } from './orbit';

export type Axes = readonly [V3, V3, V3];
export type M4 = Float32Array;
/** 視線の手前と奥の境 [m]（街と衛星を描くとき） */
export const NEAR = 0.3,
  FAR = 1600;

type Q = readonly [number, number, number, number];
function toQ([x, y, z]: Axes): Q {
  const m = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]],
    t = m[0] + m[4] + m[8];
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    return [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4];
  }
  if (m[0] > m[4] && m[0] > m[8]) {
    const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2;
    return [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s];
  }
  if (m[4] > m[8]) {
    const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2;
    return [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s];
  }
  const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2;
  return [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s];
}
function fromQ([x, y, z, w]: Q): Axes {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
  ];
}
/** 向き a から b へ回す途中 */
export function turn(a: Axes, b: Axes, t: number): Axes {
  const p = toQ(a);
  let q = toQ(b),
    c = p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3];
  if (c < 0) {
    q = [-q[0], -q[1], -q[2], -q[3]];
    c = -c;
  }
  let u = 1 - t,
    v = t;
  if (c < 0.9995) {
    const o = Math.acos(c),
      s = Math.sin(o);
    u = Math.sin((1 - t) * o) / s;
    v = Math.sin(t * o) / s;
  }
  const r = [0, 1, 2, 3].map((k) => p[k] * u + q[k] * v),
    l = Math.hypot(...r);
  return fromQ(r.map((k) => k / l) as unknown as Q);
}
/** 向き f を見て、up が画面の上になる 3 本の軸（右・上・奥の反対） */
export function look(f: V3, up: V3): Axes {
  const z = scale(unit(f), -1),
    x = unit(cross(up, z));
  return [x, cross(z, x), z];
}
/** 単位ベクトル a から b へ、球面に沿って進む途中 */
export function swing(a: V3, b: V3, t: number): V3 {
  const o = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
  if (o < 1e-6) return b;
  const s = Math.sin(o);
  return unit(add(scale(a, Math.sin((1 - t) * o) / s), b, Math.sin(t * o) / s));
}

export class Camera {
  pos: V3 = [0, 0, 1];
  ax: Axes = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  /** 縦の画角の半分の正接 */
  tan = 0.6;
  w = 1;
  h = 1;
  /** 画面の中心のずれ（画面の半分を 1 とする） */
  ox = 0;
  oy = 0;

  get asp(): number {
    return this.w / this.h;
  }
  /** 点の画面の位置（−1〜1）と、視線の向きの距離 [m]。後ろなら距離が負 */
  see(p: V3): V3 {
    return this.seen(sub(p, this.pos));
  }
  /** カメラからの相対の位置で渡す */
  seen(v: V3): V3 {
    const d = -dot(v, this.ax[2]),
      k = 1 / (Math.max(1e-9, d) * this.tan);
    return [(dot(v, this.ax[0]) * k) / this.asp + this.ox, dot(v, this.ax[1]) * k + this.oy, d];
  }
  /** 画面の点を通る視線の向き */
  ray(x: number, y: number): V3 {
    const a = (x - this.ox) * this.tan * this.asp,
      b = (y - this.oy) * this.tan;
    return unit(add(add(scale(this.ax[2], -1), this.ax[0], a), this.ax[1], b));
  }
  /** 距離 d [m] の所の 1 m が画面で何画素か */
  px(d: number): number {
    return this.h / (2 * this.tan * d);
  }
  /** 軸 f（右・上・手前）の座標で書いた、カメラからの相対の位置を画面へ移す行列 */
  matrix(f: Axes, eye: V3): M4 {
    const [X, Y, Z] = this.ax,
      a = 1 / (this.tan * this.asp),
      b = 1 / this.tan,
      c = -(FAR + NEAR) / (FAR - NEAR),
      e = (-2 * FAR * NEAR) / (FAR - NEAR),
      m = new Float32Array(16);
    const row = (v: V3): number[] => [dot(v, f[0]), dot(v, f[1]), dot(v, f[2])],
      rx = row(X),
      ry = row(Y),
      rz = row(Z),
      t = (r: number[]): number => -(r[0] * eye[0] + r[1] * eye[1] + r[2] * eye[2]),
      tz = t(rz);
    for (let k = 0; k < 3; k++) {
      m[k * 4] = rx[k] * a - rz[k] * this.ox;
      m[k * 4 + 1] = ry[k] * b - rz[k] * this.oy;
      m[k * 4 + 2] = rz[k] * c;
      m[k * 4 + 3] = -rz[k];
    }
    m[12] = t(rx) * a - tz * this.ox;
    m[13] = t(ry) * b - tz * this.oy;
    m[14] = tz * c + e;
    m[15] = -tz;
    return m;
  }
}
/** 視線の向きの距離 d を、奥行きの値（−1〜1）にする */
export const depth = (d: number): number =>
  (FAR + NEAR) / (FAR - NEAR) - (2 * FAR * NEAR) / ((FAR - NEAR) * Math.max(NEAR, d));
/** 視線が球（中心が原点、半径 R）に当たる点。当たらなければ null */
export function strike(o: V3, d: V3, R: number): V3 | null {
  const b = dot(o, d),
    q = b * b - dot(o, o) + R * R;
  if (q < 0) return null;
  const t = -b - Math.sqrt(q);
  return t > 0 ? add(o, d, t) : null;
}
/** 点 p が、球の後ろに隠れるか */
export function behind(o: V3, p: V3, R: number): boolean {
  const v = sub(p, o),
    L = len(v),
    h = strike(o, scale(v, 1 / L), R * 0.999);
  return !!h && len(sub(h, o)) < L * 0.9995;
}
