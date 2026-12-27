/** 駆動部の部品を作る道具。歯車・滑車・油圧シリンダー・ロープ */
import { add, scl, TAU, type V3 } from './math';
import { METAL, Mesh } from './mesh';

const G = '#888888';
/** 1 つの色で描く部品 */
export const made = (f: (m: Mesh) => void): Mesh => {
  const m = new Mesh();
  m.as(METAL, () => f(m));
  return m;
};
/** 輪郭 ring を y の方向に y0〜y1 の厚みで押し出す（x-z の面の形）。中は穴でもよいように、縁の面だけを張る */
export function rim(m: Mesh, ring: readonly (readonly [number, number])[], y0: number, y1: number, close = true): void {
  const n = ring.length;
  for (let i = 0; i < (close ? n : n - 1); i++) {
    const a = ring[i],
      b = ring[(i + 1) % n];
    m.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], G);
  }
}
/** 歯のある弧の輪郭。中心 (0,0)、半径 r、a0〜a1、歯 n 枚、高さ h */
export function teeth(r: number, a0: number, a1: number, n: number, h: number): [number, number][] {
  const o: [number, number][] = [],
    s = (a1 - a0) / n;
  for (let i = 0; i < n; i++)
    for (const [f, k] of [
      [0.02, 0],
      [0.24, 0],
      [0.36, 1],
      [0.64, 1],
      [0.76, 0],
      [0.98, 0],
    ]) {
      const a = a0 + (i + f) * s,
        q = r + (k - 0.5) * h;
      o.push([q * Math.cos(a), q * Math.sin(a)]);
    }
  return o;
}
/** y 軸まわりの小歯車 */
export const gear = (r: number, n: number, h: number, w: number): Mesh =>
  made((m) => {
    rim(m, teeth(r, 0, TAU, n, h), -w / 2, w / 2);
    m.rod([0, -w / 2, 0], [0, w / 2, 0], r * 0.28, G, 12, r * 0.28, true);
  });
/** y 軸まわりの滑車。スポークで回る向きが分かる */
export const pulley = (r: number, w = 0.24, spoke = 6): Mesh =>
  made((m) => {
    m.rod([0, -w / 2, 0], [0, w / 2, 0], r, G, 28);
    m.rod([0, -w / 2, 0], [0, w / 2, 0], r * 0.84, G, 28);
    m.rod([0, -w / 2, 0], [0, w / 2, 0], r * 0.16, G, 10);
    for (let i = 0; i < spoke; i++) {
      const a = (i / spoke) * TAU,
        c = Math.cos(a),
        s = Math.sin(a);
      m.beam([c * r * 0.16, 0, s * r * 0.16], [c * r * 0.84, 0, s * r * 0.84], w * 0.6, r * 0.09, G);
    }
  });
/** y 軸まわりの巻き上げドラム */
export const drum = (r: number, w: number): Mesh =>
  made((m) => {
    for (const e of [-w / 2, w / 2]) m.rod([0, e - 0.05, 0], [0, e + 0.05, 0], r * 1.28, G, 28);
    m.rod([0, -w / 2, 0], [0, w / 2, 0], r, G, 28);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU,
        c = Math.cos(a),
        s = Math.sin(a);
      for (const e of [-w / 2, w / 2])
        m.beam([c * r * 0.2, e, s * r * 0.2], [c * r * 1.26, e, s * r * 1.26], 0.1, 0.1, G);
    }
  });
/** 油圧の筒。z = 0 から上へ */
export const barrel = (r: number, l: number): Mesh =>
  made((m) => {
    m.rod([0, 0, 0], [0, 0, l], r, G, 20, r, true);
    for (const z of [0.12, 0.5]) m.rod([0, 0, l * (1 - z * 0.1)], [0, 0, l * (1 - z * 0.1) + 0.02], r * 1.16, G, 20);
    m.rod([-r * 1.4, 0, -0.05], [r * 1.4, 0, -0.05], r * 0.7, G, 14, r * 0.7, true);
  });
/** 油圧シリンダーのロッド。先が z = 0、根元が下 */
export const piston = (r: number, l: number): Mesh =>
  made((m) => {
    m.rod([0, 0, -l], [0, 0, 0], r, G, 14, r, true);
    m.rod([-r * 2.4, 0, 0], [r * 2.4, 0, 0], r * 1.5, G, 14, r * 1.5, true);
  });
/** 円弧の点。中心 c、u・v の面、角度 a0〜a1 */
export const arc = (c: V3, u: V3, v: V3, r: number, a0: number, a1: number, n = 10): V3[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return add(c, add(scl(u, r * Math.cos(a)), scl(v, r * Math.sin(a))));
  });
