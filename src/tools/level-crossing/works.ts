/** 駆動部の部品を作る道具。歯車・滑車・油圧シリンダー・ロープ */
import { TAU } from './math';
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
