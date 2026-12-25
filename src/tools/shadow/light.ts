/** 光源から見た投影と、深度の換算 */

import { look, type M4, mulM, ortho, persp } from './mat4';
import { add, mul, norm, sub, type V3 } from './mesh';

/** 太陽（向きだけを持つ）か、電球（位置を持つ）。size は太陽なら見かけの直径 [度]、電球なら直径 [m] */
export type LightDef =
  | { kind: 'sun'; el: number; az: number; at: V3; cover: number; near: number; far: number }
  | { kind: 'spot'; pos: V3; at: V3; fov: number; near: number; far: number };

export interface LightView {
  m: M4;
  /** 太陽へ向かう向き（電球では中央の向き） */
  dir: V3;
  /** 画像の上にあたる向き */
  up: V3;
  pos: V3;
  persp: boolean;
  near: number;
  far: number;
  /** 光源から 1 m（太陽では距離によらない）での絵の一辺 [m] */
  span: number;
  def: LightDef;
}
export const sunDir = (el: number, az: number): V3 => {
  const e = (el * Math.PI) / 180,
    a = (az * Math.PI) / 180;
  return [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)];
};

/** off は広い光源の中でずらす量。太陽は角度 [rad]、電球は [m] */
export function lightView(
  d: LightDef,
  off: readonly [number, number] = [0, 0],
  shift: readonly [number, number] = [0, 0],
  N = 1,
): LightView {
  const sh = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, (2 * shift[0]) / N, (2 * shift[1]) / N, 0, 1]);
  if (d.kind === 'sun') {
    let dir = sunDir(d.el, d.az);
    const back = (d.near + d.far) / 2,
      up: V3 = Math.abs(dir[1]) > 0.999 ? [0, 0, 1] : [0, 1, 0];
    if (off[0] || off[1]) {
      const v = look(dir, [0, 0, 0], up);
      dir = norm(add(dir, add(mul([v[0], v[4], v[8]], off[0]), mul([v[1], v[5], v[9]], off[1]))));
    }
    const eye = add(d.at, mul(dir, back)),
      m = mulM(sh, mulM(ortho(d.cover, d.cover, d.near, d.far), look(eye, d.at, up)));
    return { m, dir, up, pos: eye, persp: false, near: d.near, far: d.far, span: d.cover, def: d };
  }
  const dir = norm(sub(d.pos, d.at)),
    up: V3 = Math.abs(dir[1]) > 0.98 ? [0, 0, -1] : [0, 1, 0],
    v0 = look(d.pos, d.at, up),
    pos = add(d.pos, add(mul([v0[0], v0[4], v0[8]], off[0]), mul([v0[1], v0[5], v0[9]], off[1]))),
    fov = (d.fov * Math.PI) / 180,
    m = mulM(sh, mulM(persp(fov, 1, d.near, d.far), look(pos, sub(pos, dir), up)));
  return { m, dir, up, pos, persp: true, near: d.near, far: d.far, span: 2 * Math.tan(fov / 2), def: d };
}
/** 深度バッファの 0〜1 を、光源側から測った長さ [m] に直す */
export const metres = (L: LightView, z: number): number =>
  L.persp ? (L.near * L.far) / (L.far - z * (L.far - L.near)) : L.near + z * (L.far - L.near);
