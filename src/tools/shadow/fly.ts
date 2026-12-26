/** 画面の視点から光源の位置まで、視点をなめらかに移す */
import type { Cam } from './engine';
import type { LightView } from './light';
import { look, type M4, mulM, persp } from './mat4';
import { add, dot, len, lerp3, mul, norm, sub, type V3 } from './mesh';

type Q = [number, number, number, number];
/** 視点の行列の回転を四元数にする */
function quat(m: M4): Q {
  const a = m[0],
    b = m[5],
    c = m[10],
    t = a + b + c;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    return [(m[6] - m[9]) / s, (m[8] - m[2]) / s, (m[1] - m[4]) / s, s / 4];
  }
  if (a > b && a > c) {
    const s = Math.sqrt(1 + a - b - c) * 2;
    return [s / 4, (m[4] + m[1]) / s, (m[8] + m[2]) / s, (m[6] - m[9]) / s];
  }
  if (b > c) {
    const s = Math.sqrt(1 + b - a - c) * 2;
    return [(m[4] + m[1]) / s, s / 4, (m[9] + m[6]) / s, (m[8] - m[2]) / s];
  }
  const s = Math.sqrt(1 + c - a - b) * 2;
  return [(m[8] + m[2]) / s, (m[9] + m[6]) / s, s / 4, (m[1] - m[4]) / s];
}
const mat = ([x, y, z, w]: Q): M4 =>
  new Float32Array([
    1 - 2 * (y * y + z * z),
    2 * (x * y + z * w),
    2 * (x * z - y * w),
    0,
    2 * (x * y - z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z + x * w),
    0,
    2 * (x * z + y * w),
    2 * (y * z - x * w),
    1 - 2 * (x * x + y * y),
    0,
    0,
    0,
    0,
    1,
  ]);
function slerp(a: Q, b0: Q, t: number): Q {
  let d = a[0] * b0[0] + a[1] * b0[1] + a[2] * b0[2] + a[3] * b0[3];
  const b = d < 0 ? (b0.map((v) => -v) as Q) : b0;
  d = Math.min(1, Math.abs(d));
  const o = Math.acos(d);
  if (o < 1e-4) return b;
  const p = Math.sin((1 - t) * o) / Math.sin(o),
    q = Math.sin(t * o) / Math.sin(o);
  return a.map((v, i) => v * p + b[i] * q) as Q;
}
const RAD = Math.PI / 180;
/** t = 0 で画面の視点、1 で光源の位置。光源の位置では、シャドウマップとちょうど同じ範囲と向きになる */
export function fly(c: Cam, L: LightView, t: number, asp: number, reach: number): { cam: Cam; fogEye: V3 } {
  if (t <= 0) return { cam: c, fogEye: c.eye };
  const d0 = len(sub(c.eye, c.at)),
    sun = L.def.kind === 'sun',
    at1 = L.def.at,
    k1 = sun ? 0.01 : L.span / 2,
    d1 = sun ? L.span / 2 / k1 : len(sub(L.pos, at1)),
    /* 縦長の画面では、画像の左右が画面の幅に収まる画角にする */
    f1 = (2 * Math.atan(k1 / Math.min(1, asp))) / RAD,
    h0 = 2 * d0 * Math.tan((c.fov * RAD) / 2),
    h1 = 2 * d1 * Math.tan((f1 * RAD) / 2);
  const fog = (b: V3): V3 => add(c.at, mul(b, d0));
  if (t >= 0.9995) {
    /* 横長の画面では左右に余白が出る。太陽では、記録する深度の範囲より手前と奥の地面も切れないように、奥行きの範囲を広げる */
    const k = Math.max(1, asp),
      s = new Float32Array([1 / k, 0, 0, 0, 0, asp < 1 ? asp : 1, 0, 0, 0, 0, sun ? 0.12 : 1, 0, 0, 0, 0, 1]);
    return { cam: { eye: L.pos, at: at1, fov: f1, m: mulM(s, L.m) }, fogEye: fog(L.dir) };
  }
  const v0 = look(c.eye, c.at, c.up),
    v1 = look(add(at1, L.dir), at1, L.up),
    r = mat(slerp(quat(v0), quat(v1), t)),
    h = Math.exp(Math.log(h0) + (Math.log(h1) - Math.log(h0)) * t),
    fov = Math.exp(Math.log(c.fov) + (Math.log(f1) - Math.log(c.fov)) * t),
    dist = h / 2 / Math.tan((fov * RAD) / 2),
    at = lerp3(c.at, at1, t),
    back: V3 = [r[2], r[6], r[10]],
    eye = add(at, mul(back, dist)),
    x: V3 = [r[0], r[4], r[8]],
    y: V3 = [r[1], r[5], r[9]],
    vm = new Float32Array([
      x[0],
      y[0],
      back[0],
      0,
      x[1],
      y[1],
      back[1],
      0,
      x[2],
      y[2],
      back[2],
      0,
      -dot(x, eye),
      -dot(y, eye),
      -dot(back, eye),
      1,
    ]);
  return {
    cam: { eye, at, fov, m: mulM(persp(fov * RAD, asp, Math.max(0.05, dist - reach), dist + reach * 2), vm) },
    fogEye: fog(norm(back)),
  };
}
