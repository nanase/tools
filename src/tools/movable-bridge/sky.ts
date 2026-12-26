/** 空からの視点。橋の全体・待つ所・手前で待つ船が画面に入る距離を、画面の縦横比から求める */
import type { Bridge, Sky } from './bridge';
import type { Cam } from './gfx';
import { add, cross, dot, norm, scl, sub, type V3 } from './math';

const D = Math.PI / 180,
  FOV = 0.62;
/** 上は名前、下はボタンの列を避ける高さ [px] */
const TOP = 112,
  BOTTOM = 64;
const memo = new WeakMap<Bridge, { key: string; cam: Cam }>();

function frame({ a, e, x, y, z }: Sky, w: number, h: number): Cam {
  const asp = w / Math.max(1, h),
    dir: V3 = [Math.cos(a * D) * Math.cos(e * D), Math.sin(a * D) * Math.cos(e * D), Math.sin(e * D)],
    g = a < 0 ? -1 : 1,
    pts: V3[] = [
      [x[0], 0, 2],
      [x[1], 0, 2],
      [0, 0, z],
      [x[0] * 0.6, 0, z * 0.9],
      [x[1] * 0.6, 0, z * 0.9],
      [-4, g * y[0], 0],
      [4, g * y[0], 0],
      [0, -g * y[1], 0],
    ],
    ty = Math.tan(FOV / 2),
    tx = ty * asp,
    top = 1 - TOP / (h / 2),
    bottom = -1 + BOTTOM / (h / 2),
    side = asp < 1 ? 0.95 : 0.9,
    f = scl(dir, -1),
    r = norm(cross(f, [0, 0, 1])),
    u = cross(r, f);
  let at: V3 = [0, 0, 0],
    d = 150;
  /* 点の並びが画面の空いた所にちょうど入るまで、中心と距離を寄せる */
  for (let i = 0; i < 60; i++) {
    const eye = add(at, scl(dir, d));
    let x0 = 9,
      x1 = -9,
      y0 = 9,
      y1 = -9;
    for (const p of pts) {
      const v = sub(p, eye),
        depth = dot(v, f),
        px = dot(v, r) / depth / tx,
        py = dot(v, u) / depth / ty;
      x0 = Math.min(x0, px);
      x1 = Math.max(x1, px);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py);
    }
    const k = Math.max((x1 - x0) / (2 * side), (y1 - y0) / (top - bottom));
    at = add(
      at,
      add(scl(r, ((x0 + x1) / 2) * d * tx * 0.7), scl(u, ((y0 + y1) / 2 - (top + bottom) / 2) * d * ty * 0.7)),
    );
    d *= 1 + (k - 1) * 0.7;
  }
  return { eye: add(at, scl(dir, d)), at, fov: FOV };
}

/** w・h は画面の大きさ [px]、turn は中心のまわりに回す角度 */
export function skyCam(b: Bridge, w: number, h: number, turn: number): Cam {
  const key = `${w} ${h}`;
  let m = memo.get(b);
  if (m?.key !== key) {
    m = { key, cam: frame(w < h ? { ...b.sky, ...b.sky.p } : b.sky, w, h) };
    memo.set(b, m);
  }
  const { eye, at, fov } = m.cam;
  return { eye: turned(eye, at, turn), at, fov };
}

/** eye を、at を通る縦の軸のまわりに a だけ回す */
export function turned(eye: V3, at: V3, a: number): V3 {
  const v = sub(eye, at),
    c = Math.cos(a),
    s = Math.sin(a);
  return add(at, [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]]);
}
