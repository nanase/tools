/**
 * カメラとレンズの切断モデルの部品 [mm]。z はレンズの向き（センサーが 0）、y は上、x は見る人の側。
 * 補正の部分の作りは US6415105B1 の図 4・6 に合わせる: 動く台に平たいコイルを直角に 2 つ、受ける側に磁石を置く
 */
import { glass, lathe, tube } from './lathe';
import type { V3 } from './matrix';
import type { Item } from './painter';
import { box, circle, plate, rect, ring, type Shape } from './shape';

const CUT: V3 = [0.55, 0.055, 0.035],
  SHELL: V3 = [0.034, 0.036, 0.041],
  METAL: V3 = [0.55, 0.56, 0.58],
  COPPER: V3 = [0.82, 0.34, 0.12];
const NAVY: V3 = [0.09, 0.2, 0.32],
  GLASS: V3 = [0.42, 0.66, 0.85];
/** 先頭のレンズと補正レンズの位置。センサーは 0 */
export const Z = { front: 104, is: 60 };
/** 切り取る角度。上と、見る人の側を開ける */
const A0 = 118,
  A1 = 338;
/** 動かない部品、補正レンズと動く部品、センサーと動く部品 */
export const fixed: Item[] = [],
  shift: Item[] = [],
  chip: Item[] = [];
const add = (L: Item[], shape: Shape, col: V3, o: Partial<Item> = {}): Item => {
  const it = { shape, col, rough: 0.55, ...o };
  L.push(it);
  return it;
};
const turned = (prof: Parameters<typeof lathe>[0], col: V3, o: Partial<Item> = {}): void => {
  const { skin, cap } = lathe(prof, A0, A1);
  add(fixed, skin, col, o);
  add(fixed, cap, CUT, { rough: 0.7 });
};

/* 鏡筒 */
turned(
  [
    [33, 30],
    [37, 30],
    [37, 112],
    [35.5, 114],
    [33, 114],
  ],
  SHELL,
);
turned(tube(37, 39, 78, 100), [0.05, 0.052, 0.058], { rough: 0.8 });
for (let z = 79.5; z < 99; z += 2.6) turned(tube(39, 39.7, z, z + 1.3), [0.045, 0.046, 0.05], { rough: 0.8 });
turned(tube(37, 38.2, 36, 39), [0.6, 0.36, 0.09], { metal: 0.8, rough: 0.35 });
turned(
  [
    [25, 24],
    [38, 24],
    [38, 30],
    [25, 30],
  ],
  METAL,
  { metal: 0.9, rough: 0.3 },
);
turned(tube(29, 33, 99, 101.5), SHELL);
turned(tube(29, 33, 107, 109), SHELL);
turned(tube(24, 33, 85, 87), SHELL);
turned(tube(17, 33, 39, 41), SHELL);
/* ガラス */
const lens = (L: Item[], p: ReturnType<typeof glass>, a = 0.3): void => {
  add(L, lathe(p).skin, GLASS, { alpha: a, rough: 0.06, flat: true });
};
lens(fixed, glass(29, Z.front, 3, 6, 1.5));
lens(fixed, glass(23.5, 86, 2.2, -2.5, 3.2));
lens(fixed, glass(16.5, 40, 2.4, 3.2, 0.6));
/* ボディ。上と手前を開けた箱 */
add(fixed, plate(rect(-68, -47, 34, 44, 3), -20, -17), SHELL);
add(
  fixed,
  plate(
    [
      [-68, -47],
      [34, -47],
      [34, -32],
      [20, -32],
      [14.5, -35.2],
      [0, -38],
      [-14.5, -35.2],
      [-27, -27],
      [-35.2, -14.5],
      [-38, 0],
      [-35.2, 14.5],
      [-27, 27],
      [-19, 33],
      [-19, 44],
      [-68, 44],
    ],
    21,
    24,
  ),
  SHELL,
);
add(fixed, box(-68, -47, -17, 34, -44, 21, 0.2), SHELL);
add(fixed, box(-68, -44, -17, -65, 44, 21, 0.2), SHELL);
add(fixed, box(-65, 41, -17, -19, 44, 21, 0.2), SHELL);
add(fixed, box(-67, -46, 24, -48, 40, 40, 6), [0.045, 0.047, 0.052], { rough: 0.85 });
add(fixed, box(-60, 44, 2, -48, 47, 14, 4), METAL, { metal: 0.7, rough: 0.35 });
/* 切り口 */
for (const [x0, y0, z0, x1, y1, z1] of [
  [33.9, -47, -20, 34.4, 44, -17],
  [33.9, -47, -17, 34.4, -44, 21],
  [33.9, -47, 21, 34.4, -32, 24],
])
  add(fixed, box(x0, y0, z0, x1, y1, z1, 0.01), CUT, { rough: 0.7 });
/* センサーを支える板と磁石 */
add(fixed, box(-31, -27, -15, 31, 24, -13), [0.2, 0.21, 0.23], { metal: 0.6, rough: 0.45 });
for (const [x, y, a, b] of [
  [-10, 17, 8, 3.4],
  [10, 17, 8, 3.4],
  [26, -3, 3.4, 8],
])
  add(fixed, box(x - a, y - b, -13, x + a, y + b, -10.5), [0.72, 0.73, 0.76], { metal: 0.9, rough: 0.25 });
/* 補正レンズを支える板・磁石 */
turned(tube(21, 33, 49, 51.5), [0.2, 0.21, 0.23], { metal: 0.6, rough: 0.45 });
add(fixed, plate(circle(33, 90), 46.8, 49, [circle(17, 60)], true), [0.17, 0.18, 0.2], { metal: 0.6, rough: 0.45 });
const HUB: readonly (readonly [number, number, number, number])[] = [
  [0, 24, 10, 3.8],
  [24, 0, 3.8, 10],
];
for (const [x, y, a, b] of HUB) {
  add(fixed, box(x - a, y - b, 49, x + a, y, 53), [0.76, 0.77, 0.8], { metal: 0.9, rough: 0.22 });
  add(fixed, box(x - (a > b ? a : 0), y - (a > b ? 0 : b), 49, x + a, y + b, 53), [0.45, 0.46, 0.5], {
    metal: 0.9,
    rough: 0.28,
  });
}
/* ジャイロの基板 */
add(fixed, box(-13, -27.2, 70, 9, -26, 84), [0.02, 0.2, 0.1], { rough: 0.5 });
const gyro = add(fixed, box(-9, -26, 73, 1, -23, 82), [0.03, 0.03, 0.035], { rough: 0.35 });
add(fixed, box(-6, -44, -8, 30, -42.8, 14), [0.02, 0.2, 0.1], { rough: 0.5 });
for (const z of [71.5, 81.5]) add(fixed, box(-11, -33, z, -8, -27.2, z + 1.5), [0.3, 0.31, 0.33], { rough: 0.5 });
const gyroBody = add(fixed, box(13, -42.8, -2, 23, -40, 8), [0.03, 0.03, 0.035], { rough: 0.35 });

/* 補正レンズと、いっしょに動く台とコイル */
const coil = (x: number, y: number, a: number, b: number, z0: number, z1: number): Shape =>
  plate(rect(x - a, y - b, x + a, y + b, Math.min(a, b) * 0.9), z0, z1, [
    rect(x - a + 2.3, y - b + 2.3, x + a - 2.3, y + b - 2.3, Math.min(a, b) * 0.4),
  ]);
add(shift, ring(14.5, 18.5, 55.5, 64, 90), NAVY, { metal: 0.3, rough: 0.4 });
for (const [x0, y0, x1, y1] of [
  [-9, 17, 9, 28],
  [17, -9, 28, 9],
])
  add(shift, box(x0, y0, 57.4, x1, y1, 59, 1.5), NAVY, { metal: 0.3, rough: 0.4 });
for (const [x, y, a, b] of HUB)
  add(shift, coil(x, y, a + 0.6, b + 0.6, 54.4, 57.4), COPPER, { metal: 0.7, rough: 0.35 });
for (const [x, y, a, b] of HUB) add(shift, coil(x, y, a + 0.6, b + 0.6, 59, 60.4), COPPER, { metal: 0.7, rough: 0.35 });
lens(shift, glass(14.6, Z.is, 2.6, 2.6, 2.6), 0.42);
/* センサーと、いっしょに動く台とコイル */
add(chip, box(-28, -22, -6.5, 28, 21, -4.5), NAVY, { metal: 0.3, rough: 0.4 });
for (const [x, y, a, b] of [
  [-10, 17, 8, 3.4],
  [10, 17, 8, 3.4],
  [25, -3, 3.4, 8],
])
  add(chip, coil(x, y, a, b, -8.8, -6.5), COPPER, { metal: 0.7, rough: 0.35 });
add(chip, box(-20, -14, -4.5, 20, 14, -2.2), [0.55, 0.42, 0.16], { metal: 0.7, rough: 0.4 });
add(chip, box(-18, -12, -2.2, 18, 12, -0.6, 0.01), [0.1, 0.13, 0.26], { metal: 0.75, rough: 0.12 });
/** 補正の方式で色を変える、ジャイロセンサーと動く台 */
export const gyros = { lens: gyro, sensor: gyroBody };
export const frames = { lens: shift[0], sensor: chip[0] };
