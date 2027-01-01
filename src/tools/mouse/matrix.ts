/** 立体図の視点と、軸まわりの回転・拡大の行列。長さは mm で、x が右、y が上、z が手前 */
import { cross, look, type M4, mul, norm, type P3, persp } from '@lib/gfx/solid';

export { ident, type M4, move, mul, type P3 } from '@lib/gfx/solid';

export function spin(axis: 0 | 1 | 2, a: number): M4 {
  const c = Math.cos(a),
    s = Math.sin(a);
  if (axis === 0) return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
  if (axis === 1) return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
  return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}
export const scale = (x: number, y: number, z: number): M4 =>
  new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
export const apply = (m: M4, [x, y, z]: P3): P3 => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
];

/** 描く奥行きの範囲 [mm] */
const NEAR = 8;
const FAR = 7000;

/** 視点。fov は縦の画角 [rad]、aspect は図の横 ÷ 縦 */
export class Cam {
  readonly view: M4;
  private readonly right: P3;
  private readonly up: P3;
  private readonly back: P3;
  constructor(
    readonly eye: P3,
    to: P3,
    private readonly fov: number,
    private readonly aspect: number,
  ) {
    this.view = mul(persp(1 / Math.tan(fov / 2), aspect, NEAR, FAR), look(eye, to));
    this.back = norm([eye[0] - to[0], eye[1] - to[1], eye[2] - to[2]]);
    this.right = norm(cross([0, 1, 0], this.back));
    this.up = cross(this.back, this.right);
  }
  /** 立体の点の、図の中の位置（左上が 0、右下が 1） */
  at([x, y, z]: P3): readonly [number, number] {
    const m = this.view,
      w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [
      ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) / 2,
      (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) / 2,
    ];
  }
  /** 図の中の位置 (u, v) に見える、高さ h の面の点 [x, z] */
  floor(u: number, v: number, h = 0): readonly [number, number] {
    const t = Math.tan(this.fov / 2),
      a = (2 * u - 1) * t * this.aspect,
      b = (1 - 2 * v) * t,
      d = [0, 1, 2].map((i) => this.right[i] * a + this.up[i] * b - this.back[i]),
      k = (h - this.eye[1]) / Math.min(-0.02, d[1]);
    return [this.eye[0] + d[0] * k, this.eye[2] + d[2] * k];
  }
}
