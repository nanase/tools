/** 立体の図の位置・向きの計算。長さは mm、Y が上、Z が手前 */
export type V3 = readonly [number, number, number];
/** 列優先の 4×4 の行列 */
export type M4 = Float32Array;

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  unit = (a: V3): V3 => {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
export const move = (x: number, y: number, z: number): M4 =>
  new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
/** a b の順に掛ける */
export function mul(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
export function view(eye: V3, look: V3): M4 {
  const z = unit(sub(eye, look)),
    x = unit(cross([0, 1, 0], z)),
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
export function persp(f: number, asp: number): M4 {
  const n = 40,
    r = 3000;
  return new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, (2 * r * n) / (n - r), 0]);
}
export const ortho = (s: number, r: number): M4 =>
  new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / r, 0, 0, 0, -1, 1]);
/** 点を w × h の図の座標 [CSS px] に写す */
export function project(m: M4, [x, y, z]: V3, w: number, h: number): [number, number] {
  const q = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [
    ((m[0] * x + m[4] * y + m[8] * z + m[12]) / q + 1) * (w / 2),
    (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / q) * (h / 2),
  ];
}
