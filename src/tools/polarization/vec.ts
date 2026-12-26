/** 3 次元のベクトルと、列優先の 4×4 行列。立体の図は x が光の進む向き、y が上、z が手前。景色は z が上 */
export type P3 = readonly [number, number, number];
export const D2R = Math.PI / 180;
export const TAU = Math.PI * 2;

export const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mul = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: P3): P3 => mul(a, 1 / (Math.hypot(...a) || 1));

/** 振動の横の向き。角度 0 がこの向きで、光を受ける側から見て反時計回りに増える */
export const SIDE: P3 = [0, 0, -1];
/** 光の向き d に垂直で、角度 90° にあたる向き */
export const upOf = (d: P3): P3 => unit(cross(d, SIDE));

export type M4 = readonly number[];
export const EYE4: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mul4(a: M4, b: M4): M4 {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
export function lookAt(e: P3, c: P3): M4 {
  const f = unit(add(c, e, -1));
  const s = unit(cross(f, Math.abs(f[1]) > 0.95 ? [0, 0, -1] : [0, 1, 0]));
  const u = cross(s, f);
  return [s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, e), -dot(u, e), dot(f, e), 1];
}
/** 縦の画角 fy [rad]。up は絵を上へずらす量（図の高さの半分を 1 とする） */
export function persp(fy: number, asp: number, n: number, f: number, up = 0): M4 {
  const t = 1 / Math.tan(fy / 2);
  return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, up, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0];
}
export const ortho = (s: number, n: number, f: number): M4 => [
  1 / s,
  0,
  0,
  0,
  0,
  1 / s,
  0,
  0,
  0,
  0,
  2 / (n - f),
  0,
  0,
  0,
  (f + n) / (n - f),
  1,
];
/** 点 c を通る向き d の軸のまわりに a [rad] 回す */
export function spin(c: P3, d: P3, a: number): M4 {
  const s = Math.sin(a);
  const k = 1 - Math.cos(a);
  /* ロドリゲスの式で、軸ごとの単位ベクトルを回す */
  const col = (e: P3): P3 => add(add(e, cross(d, e), s), cross(d, cross(d, e)), k);
  const [x, y, z] = [col([1, 0, 0]), col([0, 1, 0]), col([0, 0, 1])];
  const move = add(add(add(c, x, -c[0]), y, -c[1]), z, -c[2]);
  return [...x, 0, ...y, 0, ...z, 0, ...move, 1];
}
