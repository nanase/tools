/** 光学式のマウスの中の部品と、光の道すじ。長さは mm */
import { type P3, Solid } from '@lib/gfx/solid';
import { HOLE } from './outside';
import { isFaint } from './sensor';
import { beam, plate, rod } from './shape';
import type { Mat } from './surface';

/** レンズとセンサの前後の位置 */
const Z = HOLE[1];
/** LED の光の軸の高さ */
const AXIS = 9.6;

/** 断面 [z, y] を x0 から x1 まで伸ばした形。点は +x から見て右回りで、tris は両端の面の分け方 */
function slab(
  p: readonly (readonly [number, number])[],
  x0: number,
  x1: number,
  tris: readonly (readonly [number, number, number])[],
): Solid {
  const o = new Solid(),
    at = (x: number, i: number): P3 => [x, p[i][1], p[i][0]];
  p.forEach((_, i) => {
    const k = (i + 1) % p.length;
    o.quad(at(x0, i), at(x0, k), at(x1, k), at(x1, i));
  });
  for (const [a, b, c] of tris) o.tri(at(x1, a), at(x1, b), at(x1, c)).tri(at(x0, c), at(x0, b), at(x0, a));
  return o;
}
/** ライトガイドの断面。上の斜めの面で下へ、下の斜めの面で机の方へ反射させる */
const GUIDE = [
  [Z + 18, 11.73],
  [Z + 18, 8.3],
  [Z + 15.2, 8.3],
  [Z + 13.4, 4.64],
  [Z + 9.6, 1.52],
  [Z + 9, 1.52],
  [Z + 9.4, 4.4],
  [Z + 11.9, 7.91],
] as const;
const mirrorFace = (a: number, b: number): number[] => {
  const [[az, ay], [bz, by]] = [GUIDE[a], GUIDE[b]];
  return new Solid().quad([-4, ay, az], [-4, by, bz], [4, by, bz], [4, ay, az]).d;
};
/** センサのパッケージ。下の面に受光面の窓がある。right は右の端の位置（断面では中央で切る） */
const chip = (right: number): number[] => {
  const o = new Solid()
    .box(-5, right, 6.6, 11.4, Z - 6.2, Z - 1)
    .box(-5, right, 6.6, 11.4, Z + 1, Z + 6.2)
    .box(-5, right, 8.3, 11.4, Z - 1, Z + 1)
    .box(-5, -1, 6.6, 8.29, Z - 1, Z + 1);
  if (right > 1) o.box(1, right, 6.6, 8.29, Z - 1, Z + 1);
  return o.d;
};

export const optic = () => ({
  obase: plate(0.5, 2.2, [0, Z + 3, 6.2, 9]).d,
  /** 基板。センサと LED の間は切り抜いてある */
  opcb: new Solid()
    .box(-22, 22, 7, 8.2, -48, Z - 4)
    .box(-22, 22, 7, 8.2, Z + 21, 34)
    .box(-22, -5, 7, 8.2, Z - 4, Z + 21)
    .box(5, 22, 7, 8.2, Z - 4, Z + 21).d,
  /** 上下に凸のレンズと、その枠 */
  lens: rod(
    1,
    [0, 4.1, Z],
    [
      [-1, 0],
      [-0.86, 0.8],
      [-0.4, 1.7],
      [0, 2.2],
      [0.4, 1.7],
      [0.86, 0.8],
      [1, 0],
    ],
    40,
  ).d,
  mount: rod(
    1,
    [0, 4.1, Z],
    [
      [-0.4, 2.1],
      [-0.4, 4],
      [0.4, 4],
      [0.4, 2.1],
      [-0.4, 2.1],
    ],
    40,
  ).d,
  chip: chip(5),
  chipcut: chip(-0.02),
  /** 受光面 */
  die: new Solid().box(-1.1, 1.1, 8.1, 8.35, Z - 0.99, Z + 0.99).d,
  pins: Array.from({ length: 8 }, (_, i) => {
    const z = Z - 5 + (i >> 1) * 3.2;
    return i % 2 ? new Solid().box(5, 5.7, 4.5, 9.5, z, z + 0.8).d : new Solid().box(-5.7, -5, 4.5, 9.5, z, z + 0.8).d;
  }).flat(),
  oled: rod(
    2,
    [0, AXIS, Z + 24],
    [
      [6, 0],
      [6, 2.9],
      [5, 2.9],
      [5, 2.5],
      [-2, 2.5],
      [-3.6, 1.8],
      [-4.4, 0],
    ],
    36,
  ).d,
  guide: slab(GUIDE, -4, 4, [
    [0, 1, 2],
    [0, 2, 7],
    [2, 3, 7],
    [3, 6, 7],
    [3, 4, 6],
    [4, 5, 6],
  ]).d,
  /** ライトガイドの中で光が反射する 2 つの面 */
  faces: [...mirrorFace(7, 0), ...mirrorFace(4, 3)],
});

export interface Ray {
  /** 通る点 [z, y] */
  readonly p: readonly (readonly [number, number])[];
  /** 左右の位置 */
  readonly x: number;
  /** 強さ（0〜1） */
  readonly k: number;
}
/** ライトガイドから出た光の、水平に進む長さに対する下がる高さ（水平から約 15°） */
const SLOPE = 3 / 11.4;
/** 光の道すじ。断面の中だけの模式的なもの */
export function rays(mat: Mat): Ray[] {
  const out: Ray[] = [],
    side = [-1, 0, 1];
  for (const x of [-1.2, 0])
    for (const s of side) {
      /* 水平に入った光が、上の面と下の面で 1 回ずつ反射して面に当たる */
      const y = AXIS + s * 0.45,
        z = Z + 14.6 + (y - AXIS) / 0.627,
        a = (y - 3 - 0.82 * (z - Z - 11.4)) / (0.9 - 0.82 * 0.436),
        turn = [z - 0.436 * a, y - 0.9 * a] as const,
        hit = turn[0] - turn[1] / SLOPE;
      out.push({ p: [[Z + 20, y], [z, y], turn, [hit, 0]], x, k: 1 });
      /* 水平から約 15° で入る光は、ガラス（屈折率 1.5）の中では水平から約 50° になる */
      if (mat === 'glass')
        out.push({
          p: [
            [hit, 0],
            [hit - 5, -5.95],
          ],
          x,
          k: 0.8,
        });
      /* 鏡で反射した光は底の穴の縁に当たって止まる */
      if (mat === 'mirror')
        out.push({
          p: [
            [hit, 0],
            [Z - 6, (hit - Z + 6) * SLOPE],
          ],
          x,
          k: 0.9,
        });
    }
  if (isFaint(mat)) {
    /* ほこりや拭き跡で散った光だけが、わずかにレンズに入る */
    out.push({
      p: [
        [Z, 0],
        [Z, 4.1],
        [Z, 8.1],
      ],
      x: 0,
      k: 0,
    });
    return out;
  }
  for (const s of side) {
    const e = Z + s * 0.5;
    /* レンズに入って、受光面の反対側に集まる光 */
    for (const f of side)
      out.push({
        p: [
          [e, 0],
          [e + f * 1.5, 4.1],
          [Z - s * 0.5, 8.1],
        ],
        x: 0,
        k: 0.42,
      });
    /* レンズの外へ散る光 */
    for (const f of [-1, 1])
      out.push({
        p: [
          [e, 0],
          [e + f * (2.6 + s), 2.6],
        ],
        x: 0,
        k: 0.16,
      });
  }
  return out;
}
/** 光の道すじの形。r は太さ */
export function rayBeams(mat: Mat, r: number): Solid {
  const o = new Solid();
  for (const { p, x, k } of rays(mat))
    for (let i = 0; i + 1 < p.length; i++)
      beam(o, [x, p[i][1], p[i][0]], [x, p[i + 1][1], p[i + 1][0]], r * (k ? 0.55 + k * 0.6 : 0.3));
  return o;
}
