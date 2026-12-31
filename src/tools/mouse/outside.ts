/** 立体図のうち、マウスの外側・ケーブル・机・ディスプレイの形。長さは mm */
import { type P3, Solid } from '@lib/gfx/solid';
import { MONITOR, PAD, STAND } from './place';
import { cord, drum, plate, rod, shell, topAt } from './shape';

/** センサの穴の中心 [x, z] */
export const HOLE = [0, 8] as const;
/** ホイールの中心 */
export const WHEEL: P3 = [0, topAt(-30) - 5.2, -30];

/** ホイール。中心は原点で、軸は x。縁に 30 本の山がある */
function wheel(): Solid {
  const o = drum(0, [0, 0, 0], 11, -3, 3, 60);
  for (let k = 0; k < 30; k++) {
    const a = (k / 30) * 2 * Math.PI,
      c = Math.cos(a),
      s = Math.sin(a),
      w = 0.55,
      p = (x: number, r: number, t: number): P3 => [x, r * c - t * s, r * s + t * c],
      rib = [
        [11, -w],
        [11.7, -w * 0.6],
        [11.7, w * 0.6],
        [11, w],
      ] as const;
    for (const i of [1, 0, 2]) {
      const [r0, t0] = rib[i],
        [r1, t1] = rib[i + 1];
      o.quad(p(-3, r0, t0), p(-3, r1, t1), p(3, r1, t1), p(3, r0, t0));
    }
  }
  return o;
}
/** ホイールの軸と、軸を支える 2 本の柱 */
const axle = (): number[] => [
  ...rod(
    0,
    [0, 0, 0],
    [
      [-9, 0],
      [-9, 1],
      [9, 1],
      [9, 0],
    ],
    20,
  ).d,
  ...[-9, 7.4].flatMap((x) => new Solid().box(x, x + 1.6, 8.2 - WHEEL[1], 1.6, -2.2, 2.2).d),
];
const flat = (r: number): Solid => new Solid().quad([-r, 0, r], [r, 0, r], [r, 0, -r], [-r, 0, -r]);

export const outside = () => ({
  body: shell().d,
  base: plate(0.5, 2.4, [...HOLE, 6, 7.5]).d,
  wheel: wheel().d,
  axle: axle(),
  /** 底の前後の、滑りをよくする足 */
  foot: [...drum(1, [0, 0, -44], 9, 0, 0.6).d, ...drum(1, [0, 0, 45], 11, 0, 0.6).d],
  desk: flat(6000).d,
  /** 絵の座標が 0〜1 になる板。大きさは行列で決める */
  screen: new Solid().quad([0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]).d,
  /** 幅 240 mm・高さ 135 mm の画面の外側。大きさは行列で決める */
  bezel: new Solid().box(-124, 124, -6, 139, -7, 0).d,
  stand: [
    ...rod(
      1,
      [0, 0, 0],
      [
        [0, 0],
        [0, STAND.r],
        [2.5, STAND.r],
        [3.5, STAND.r - 4],
        [3.5, 0],
      ],
    ).d,
    ...new Solid().box(-9, 9, 0, 60, STAND.back - 14, STAND.back - 8).d,
  ],
  /** ガラス板の厚み。大きさは行列で決める */
  edge: new Solid().box(-1, 1, -0.2, 1.1, -1, 1).d,
});

/** 台の後ろの端より手前の、ケーブルが横へ回る位置 */
const FRONT = PAD[1] - PAD[3] - 14;
/** 机の上のケーブル。ディスプレイの台の手前と右を回って奥へ抜ける。(x, y, z) はマウスの位置と高さ */
export function deskCable(x: number, y: number, z: number): Solid {
  const e = Math.max(66, x + 6),
    n = z - 54,
    k = Math.min(1, Math.max(0, (n - FRONT) / 60)),
    low = 2.4;
  return cord(
    [
      [x, y + 7, n + 1],
      [x, y + 6, n - 5],
      [x + (e - x) * 0.12, 3 + y * 0.4, FRONT + 2 + 10 * k],
      [x + (e - x) * 0.55, low, FRONT],
      [e, low, FRONT - 14],
      [e + 12, low, FRONT - 90],
      [e + 16, low, FRONT - 260],
    ],
    2,
    80,
    10,
  );
}
/** 「内部構造」のケーブル。ディスプレイがないので、奥までまっすぐつなぐ */
export function plainCable(x: number, y: number, z: number): Solid {
  const [tx, tz] = [130, -520],
    low = 2.4;
  return cord(
    [
      [x, y + 7, z - 53],
      [x, y + 6, z - 66],
      [x + (tx - x) * 0.25 + 8, 3, z - 96],
      [x + (tx - x) * 0.7 - 6, low, (z + tz) / 2 - 40],
      [tx, low, tz],
    ],
    2,
    60,
    10,
  );
}
/** ディスプレイの画面の縦の長さ */
export const SCREEN_H = (MONITOR.w * 9) / 16;
