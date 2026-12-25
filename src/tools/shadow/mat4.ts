/** 4×4 の行列（列優先） */
import { cross, dot, norm, sub, type V3 } from './mesh';
export type M4 = Float32Array;
export function mulM(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}
/** eye から前 f を見る。up は上のめやす */
export function look(eye: V3, at: V3, up: V3 = [0, 1, 0]): M4 {
  const z = norm(sub(eye, at)),
    x = norm(cross(up, z)),
    y = cross(z, x);
  return new Float32Array([
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -dot(x, eye),
    -dot(y, eye),
    -dot(z, eye),
    1,
  ]);
}
export function persp(fovY: number, asp: number, n: number, f: number): M4 {
  const t = 1 / Math.tan(fovY / 2);
  return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
}
export function ortho(w: number, h: number, n: number, f: number): M4 {
  return new Float32Array([2 / w, 0, 0, 0, 0, 2 / h, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1]);
}
/** 点を写す。[x, y, z, w]（w で割る前） */
export const apply = (m: M4, p: V3): [number, number, number, number] =>
  [0, 1, 2, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]) as [
    number,
    number,
    number,
    number,
  ];
/** w で割った後の点 */
export const project = (m: M4, p: V3): V3 => {
  const [x, y, z, w] = apply(m, p);
  return [x / w, y / w, z / w];
};
