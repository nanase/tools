/** 設備の置き場所と、設備をつなぐ配線の道順。手前の物を 180° 回すと奥の物になる */
import { DIM, END, LEN, START, TRAIN } from './dims';
import { apply, chain, FLIP, type M4, mul, RZ, T, type V3 } from './math';
import { ARROW_Z, BUTTON_Z, CROSS_Z, EYE_Z, FLASH_Z, HORN_Z, LAMP_X, LAMP_Z } from './post';

const pair = (m: M4): readonly [M4, M4] => [m, mul(FLIP, m)];
export const GATES = pair(T(-DIM.hingeX, -DIM.gate, 0));
export const POSTS = pair(T(-DIM.postX, -DIM.postY, 0));
/** 特殊信号発光機。+x へ進む列車（奥の線路）には左の +y 側、-x へ進む列車には -y 側に置く */
export const FLASHERS = pair(T(-DIM.flashX, DIM.flashY, 0));
const EYES: readonly V3[] = [
  [-4.45, -4.15, 0],
  [4.45, -4.15, 0],
  [4.45, 4.15, 0],
  [-4.45, 4.15, 0],
];
export const EYE_AT = EYES.map((v) => T(...v));
export const CABINET: V3 = [-9.1, -5.7, 0];
/** 踏切制御子の箱を線路の外側に置く。d は検知する列車の向き */
const sensorAt = (d: 1 | -1, x: number): M4 => (d > 0 ? chain(T(x, DIM.track, 0), RZ(Math.PI)) : T(x, -DIM.track, 0));
export const SENSORS = [sensorAt(1, -START), sensorAt(1, END), sensorAt(-1, START), sensorAt(-1, -END)];
/** 進む向き d の線路の上で、踏切の中心から進む向きに s だけ離れた位置 */
export const trackAt = (d: 1 | -1, s: number): M4 =>
  d > 0 ? T(s, DIM.track, 0) : chain(T(-s, -DIM.track, 0), RZ(Math.PI));

/** 障害物検知装置の光軸 */
export const BEAMS = [
  [0, 2],
  [1, 3],
  [0, 1],
  [3, 2],
].map((q) => q.map((i): V3 => [EYES[i][0], EYES[i][1], EYE_Z]));

export type Dev = 'lamp' | 'horn' | 'cross' | 'arrow' | 'gate' | 'pole' | 'button' | 'eye' | 'flash' | 'sensor' | 'box';
/** 図の中で選べる設備。at は選ぶ位置、r は選べる半径 [m]、eye と look は近づいた視点 */
export interface Device {
  at: readonly V3[];
  eye: V3;
  look: V3;
  r: number;
}
/** 警報機の部品。手前と奥の 2 か所にある */
const onPost = (z: number, eye: V3, look: V3, r: number): Device => ({
  at: [
    [-DIM.postX, -DIM.postY - 0.15, z],
    [DIM.postX, DIM.postY, z],
  ],
  eye,
  look,
  r,
});
export const DEVICES: Readonly<Record<Dev, Device>> = {
  lamp: {
    at: [
      [-DIM.postX - LAMP_X, -6.1, LAMP_Z],
      [-DIM.postX + LAMP_X, -6.1, LAMP_Z],
      [DIM.postX, 6, LAMP_Z],
    ],
    eye: [-3.7, -10, 2.1],
    look: [-4.75, -6, 2.3],
    r: 0.4,
  },
  cross: onPost(CROSS_Z, [-3.6, -10.4, 2.3], [-4.7, -6, 2.8], 0.6),
  horn: onPost(HORN_Z, [-3.4, -9.6, 2.9], [-4.75, -6, 3.45], 0.25),
  arrow: onPost(ARROW_Z, [-4, -9.4, 1.75], [-4.8, -6, 1.85], 0.35),
  button: onPost(BUTTON_Z, [-4.2, -8.6, 1.5], [-4.85, -6, 1.3], 0.25),
  gate: {
    at: [
      [-DIM.hingeX, -5.3, 0.75],
      [DIM.hingeX, 5.2, 0.75],
    ],
    eye: [-3.1, -9.6, 1.9],
    look: [-4.3, -5.2, 1],
    r: 0.5,
  },
  /* 遮断かんの上の点は、角度に合わせて別に求める */
  pole: { at: [], eye: [-9.5, -14.5, 2.9], look: [-3.9, -5, 2.5], r: 0.4 },
  eye: {
    at: EYES.map(([x, y]): V3 => [x, y, EYE_Z]),
    eye: [8.4, -12.4, 3.4],
    look: [1.6, -2.4, 0.5],
    r: 0.3,
  },
  sensor: {
    at: [
      [END, 4.5, 0],
      [-END, -3.35, 0],
    ],
    eye: [9.7, 4.6, 1.55],
    look: [6.9, 3.35, 0.05],
    r: 0.3,
  },
  box: { at: [[CABINET[0], CABINET[1], 0.8]], eye: [-6.9, -10.4, 2.1], look: [-8.8, -5.6, 0.8], r: 0.6 },
  flash: {
    at: [
      [DIM.flashX, -DIM.flashY, FLASH_Z],
      [-DIM.flashX, DIM.flashY, FLASH_Z],
    ],
    eye: [52, -6.6, 3.1],
    look: [44.5, -4.7, 3.35],
    r: 0.45,
  },
};

/** 配線。start と end は警報開始点と警報終止点から器具箱まで、lamp は警報機へ、power は遮断機へ、sos は非常ボタンから発光機まで */
export interface Cable {
  on: 'start' | 'end' | 'lamp' | 'power' | 'sos';
  /** start と end の、検知する列車の向き */
  d?: 1 | -1;
  path: readonly V3[];
}
/** 地面の下に見せる配線の高さ */
const LOW = -0.3;
const C: V3 = [CABINET[0], CABINET[1], 0.35],
  X = CABINET[0];
export const CABLES: readonly Cable[] = [
  {
    on: 'start',
    d: -1,
    path: [[START, -3.4, 0], [START, -4.4, LOW], [X + 0.2, -4.4, LOW], [X + 0.2, -5.7, LOW], C],
  },
  {
    on: 'start',
    d: 1,
    path: [[-START, 3.4, 0], [-START, 4.6, LOW], [X - 0.3, 4.6, LOW], [X - 0.3, -5.7, LOW], C],
  },
  { on: 'end', d: -1, path: [[-END, -3.4, 0], [-END, -4.7, LOW], [X, -4.7, LOW], C] },
  { on: 'end', d: 1, path: [[END, 4.5, 0], [END, 5.1, LOW], [X - 0.1, 5.1, LOW], [X - 0.1, -5.7, LOW], C] },
  { on: 'lamp', path: [C, [X, -6.4, LOW], [-4.95, -6.4, LOW], [-4.95, -6, 0], [-4.95, -6, 3.6]] },
  {
    on: 'lamp',
    path: [C, [X, -6.5, LOW], [5.6, -6.5, LOW], [5.6, 6, LOW], [4.95, 6, LOW], [4.95, 6, 3.6]],
  },
  {
    on: 'power',
    path: [C, [X, -5.7, LOW], [-4.65, -5.7, LOW], [-4.65, -5.2, 0.05], [-4.65, -5.26, 0.42]],
  },
  {
    on: 'power',
    path: [
      C,
      [X, -5.9, LOW],
      [5.9, -5.9, LOW],
      [5.9, 5.7, LOW],
      [4.65, 5.7, LOW],
      [4.65, 5.2, 0.05],
      [4.65, 5.26, 0.42],
    ],
  },
  {
    on: 'sos',
    path: [
      [-4.95, -6.15, BUTTON_Z],
      [-4.95, -5, LOW],
      [-4.95, -4.7, LOW],
      [DIM.flashX, -4.7, LOW],
      [DIM.flashX, -DIM.flashY, 0],
      [DIM.flashX, -DIM.flashY, FLASH_Z],
    ],
  },
  {
    on: 'sos',
    path: [
      [-4.95, -6.15, BUTTON_Z],
      [-5.2, -5, LOW],
      [-5.4, 4.7, LOW],
      [-DIM.flashX, 4.7, LOW],
      [-DIM.flashX, DIM.flashY, 0],
      [-DIM.flashX, DIM.flashY, FLASH_Z],
    ],
  },
];

/** 列車 1 本の各車両の中心の位置。先頭の位置が s */
export const coachAt = (d: 1 | -1, s: number, k: number): M4 => trackAt(d, s - TRAIN.car / 2 - k * TRAIN.car);
/** 列車の、線路に沿った範囲（x の小さい方と大きい方） */
export const reachOf = (q: { d: 1 | -1; s: number }): [number, number] => {
  const a = q.d * q.s,
    b = q.d * (q.s - LEN);
  return a < b ? [a, b] : [b, a];
};
/** 向きだけを変える */
export const turned = (m: M4, v: V3): V3 => {
  const a = apply(m, v);
  return [a[0] - m[12], a[1] - m[13], a[2] - m[14]];
};
