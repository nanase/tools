/** 立体の図の行列（列の順の 4 × 4）と、3 次元のベクトル */
export type M4 = Float32Array<ArrayBuffer>;
export type V3 = readonly [number, number, number];

export const identity = (): M4 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export function multiply(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
export const translation = (x: number, y: number, z: number): M4 =>
  new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
export function rotationX(a: number): M4 {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
}
export function rotationY(a: number): M4 {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}

export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const unit = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** eye から at を見る。画面の上が z の正の側 */
export function lookAt(eye: V3, at: V3): M4 {
  const f = unit(sub(at, eye)),
    s = unit(cross(f, [0, 0, 1])),
    u = cross(s, f);
  return new Float32Array([
    ...[s[0], u[0], -f[0], 0],
    ...[s[1], u[1], -f[1], 0],
    ...[s[2], u[2], -f[2], 0],
    ...[-dot(s, eye), -dot(u, eye), dot(f, eye), 1],
  ]);
}
/** 透視投影。fov は縦の画角、lift は画面の中心を縦にずらす量 */
export function perspective(fov: number, aspect: number, near: number, far: number, lift: number): M4 {
  const t = 1 / Math.tan(fov / 2),
    d = near - far;
  return new Float32Array([
    ...[t / aspect, 0, 0, 0],
    ...[0, t, 0, 0],
    ...[0, lift, (far + near) / d, -1],
    ...[0, 0, (2 * far * near) / d, 0],
  ]);
}
/** 平行投影。r は見える範囲の半分 */
export function orthographic(r: number, near: number, far: number): M4 {
  const d = far - near;
  return new Float32Array([
    ...[1 / r, 0, 0, 0],
    ...[0, 1 / r, 0, 0],
    ...[0, 0, -2 / d, 0],
    ...[0, 0, -(far + near) / d, 1],
  ]);
}
/** 点 p を画面の位置（−1〜1）にする */
export function projectPoint(m: M4, p: V3): [number, number] {
  const at = (r: number): number => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r],
    w = at(3);
  return [at(0) / w, at(1) / w];
}
/** 点 p を行列 m で動かす */
export const apply = (m: M4, [x, y, z]: V3): V3 => {
  const at = (r: number): number => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r];
  return [at(0), at(1), at(2)];
};
