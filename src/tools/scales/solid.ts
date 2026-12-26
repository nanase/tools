/** 立体の部品の形と、視点の行列。1 頂点は位置と法線の 6 つの数。x は右、y は上、z は手前 */
export type P3 = readonly [number, number, number];
/** 4×4 の行列（列の順） */
export type M4 = Float32Array<ArrayBuffer>;

export class Solid {
  readonly d: number[] = [];
  /** 三角形。法線を省くと、面の向きにする */
  tri(a: P3, b: P3, c: P3, na?: P3, nb?: P3, nc?: P3): void {
    const n = na ?? norm(cross(sub(b, a), sub(c, a)));
    this.d.push(...a, ...n, ...b, ...(nb ?? n), ...c, ...(nc ?? n));
  }
  quad(a: P3, b: P3, c: P3, d: P3): void {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  /** 上の角を b だけ落とした箱 */
  block(x0: number, x1: number, y1: number, z0: number, z1: number, b: number): void {
    const ring = (y: number, d: number): P3[] => [
        [x0 + d + b, y, z1 - d],
        [x1 - d - b, y, z1 - d],
        [x1 - d, y, z1 - d - b],
        [x1 - d, y, z0 + d + b],
        [x1 - d - b, y, z0 + d],
        [x0 + d + b, y, z0 + d],
        [x0 + d, y, z0 + d + b],
        [x0 + d, y, z1 - d - b],
      ],
      r = [ring(0, 0), ring(y1 - b, 0), ring(y1 - b * 0.3, b * 0.3), ring(y1, b)],
      top = r[3];
    for (let k = 0; k < 3; k++)
      for (let i = 0; i < 8; i++) this.quad(r[k][i], r[k][(i + 1) % 8], r[k + 1][(i + 1) % 8], r[k + 1][i]);
    for (let i = 1; i < 7; i++) this.tri(top[0], top[i], top[i + 1]);
  }
  ball(r: number, n = 18): void {
    const at = (i: number, k: number): P3 => {
      const u = (i / n) * Math.PI,
        v = (k / n) * Math.PI;
      return [Math.sin(u) * Math.cos(v), Math.cos(u), -Math.sin(u) * Math.sin(v)];
    };
    const p = (q: P3): P3 => [q[0] * r, q[1] * r, q[2] * r];
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 2 * n; k++) {
        const a = at(i, k),
          b = at(i + 1, k),
          c = at(i + 1, k + 1),
          d = at(i, k + 1);
        if (i < n - 1) this.tri(p(a), p(b), p(c), a, b, c);
        if (i) this.tri(p(a), p(c), p(d), a, c, d);
      }
  }
}
export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a: P3): P3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mat = (...v: number[]): M4 => new Float32Array(v);

export function mul(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
/** (x, y, z) へ動かす。横は w 倍、縦は h 倍にする */
export const move = (x: number, y: number, z: number, w = 1, h = 1): M4 =>
  mat(w, 0, 0, 0, 0, h, 0, 0, 0, 0, w, 0, x, y, z, 1);
/** eye から to を見る */
export function look(eye: P3, to: P3): M4 {
  const z = norm(sub(eye, to)),
    x = norm(cross([0, 1, 0], z)),
    y = cross(z, x);
  return mat(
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
  );
}
/** 遠近のある投影。f は縦の画角の半分の余接 */
export const persp = (f: number, asp: number, n: number, far: number): M4 =>
  mat(f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + n) / (n - far), -1, 0, 0, (2 * far * n) / (n - far), 0);
export const ortho = (w: number, h: number, n: number, far: number): M4 =>
  mat(1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (far - n), 0, 0, 0, -(far + n) / (far - n), 1);
