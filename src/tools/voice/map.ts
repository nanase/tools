/** 1・2 番目の共鳴の地図と、その高さを作る舌と唇の形（grid.json） */
import grid from './grid.json';
import type { Form } from './vowels';

const { nx, ny, f1, f2 } = grid,
  S = grid.s as number[][],
  L = Math.log;
/** 男性の声道（16.8 cm）に直した共鳴の高さから、格子の中の位置 */
export const cell = (a: number, b: number): [number, number] => [
  ((L(b) - L(f2[0])) / (L(f2[1]) - L(f2[0]))) * (nx - 1),
  ((L(a) - L(f1[0])) / (L(f1[1]) - L(f1[0]))) * (ny - 1),
];
export const freq = (x: number, y: number): [number, number] => [
  Math.exp(L(f1[0]) + (y / (ny - 1)) * (L(f1[1]) - L(f1[0]))),
  Math.exp(L(f2[0]) + (x / (nx - 1)) * (L(f2[1]) - L(f2[0]))),
];
const ok = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < nx && j < ny && S[j * nx + i][3] === 1;
/** 格子の中の位置の形。人の口で作れない所なら null */
export function formAt(x: number, y: number): Form | null {
  const i = Math.floor(x),
    j = Math.floor(y);
  let w = 0;
  const o = [0, 0, 0];
  for (const [a, b] of [
    [i, j],
    [i + 1, j],
    [i, j + 1],
    [i + 1, j + 1],
  ] as const) {
    const k = (1 - Math.abs(x - a)) * (1 - Math.abs(y - b));
    if (k <= 1e-9) continue;
    if (!ok(a, b)) continue;
    w += k;
    for (let n = 0; n < 3; n++) o[n] += k * S[b * nx + a][n];
  }
  return w < 0.45 ? null : { q1: o[0] / w, q2: o[1] / w, lip: o[2] / w };
}
/** その位置が作れる範囲にどれだけ入っているか（0〜1） */
export function cover(x: number, y: number): number {
  const i = Math.floor(x),
    j = Math.floor(y);
  let w = 0;
  for (const [a, b] of [
    [i, j],
    [i + 1, j],
    [i, j + 1],
    [i + 1, j + 1],
  ] as const)
    if (ok(a, b)) w += (1 - Math.abs(x - a)) * (1 - Math.abs(y - b));
  return w;
}
/** 作れる範囲へ寄せる */
export function inside(x: number, y: number): [number, number] {
  let a = Math.min(nx - 1, Math.max(0, x)),
    b = Math.min(ny - 1, Math.max(0, y));
  const cx = (nx - 1) * 0.45,
    cy = (ny - 1) * 0.42;
  for (let k = 0; k < 60 && !formAt(a, b); k++) {
    a += (cx - a) * 0.04;
    b += (cy - b) * 0.04;
  }
  return [a, b];
}
