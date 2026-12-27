/** 「ブレーキの中」の図に渡す値と、広い画面・狭い画面の配置 */
import type { Hydraulics, Shot } from './record';
import type { Road } from './road';
import type { Phase } from './wheel';

export interface Inside extends Hydraulics {
  t: number;
  abs: boolean;
  /** 前輪の側とペダルの側の圧力 0〜1（この路面で滑り出す圧力を基準にする） */
  p: number;
  /** 滑り出す圧力の、同じ基準での位置 */
  edge: number;
  pedal: number;
  phase: Phase;
  /** ABS が圧力を加減している間 */
  working: boolean;
  ang: number;
  x: number;
  v: number;
  w: number;
  slip: number;
  mu: number;
  road: Road;
  /** 1 秒（見た目の時間）に回る角 [rad]。速すぎる模様を薄くするのに使う */
  spin: number;
  shots: readonly Shot[];
  halt: number;
  v0: number;
  /** 障害物に当たった後なら、そのときの速さ [km/h] */
  hit: number | null;
}
export interface Lay {
  W: number;
  H: number;
  small: boolean;
  /** 左上の角と倍率 */
  pedal: readonly [number, number, number];
  unit: readonly [number, number, number];
  corner: readonly [number, number, number];
  /** 断面を囲む面。名前は内側の上と下に並べる */
  panel: readonly [number, number, number, number];
  ecu: readonly [number, number, number, number];
  wheel: readonly [number, number, number];
  graph: readonly [number, number, number, number];
  /** 色の見方。狭い画面では、グラフの色が兼ねるので出さない */
  heat: readonly [number, number, number] | null;
  /** ランプの左上と、ランプどうしのすき間 */
  state: readonly [number, number, number];
  /** 配管がキャリパーへ向かう途中の縦の位置 */
  riser: number;
  wire: number;
}
export const WIDE: Lay = {
  W: 1146,
  H: 570,
  small: false,
  pedal: [18, 58, 1],
  unit: [278, 146, 0.94],
  corner: [636, 225, 1],
  panel: [622, 203, 192, 268],
  ecu: [578, 144, 82, 50],
  wheel: [964, 356, 142],
  graph: [12, 318, 254, 240],
  heat: [700, 28, 150],
  state: [280, 116, 21],
  riser: 594,
  wire: 614,
};
export const tall = (h: number): Lay => ({
  W: 388,
  H: h,
  small: true,
  pedal: [8, 58, 0.62],
  unit: [8, 172, 0.7],
  corner: [268, 230, 0.7],
  panel: [258, 208, 127, 199],
  ecu: [231, 173, 62, 32],
  wheel: [288, h - 152, 92],
  graph: [8, h - 222, 180, 212],
  heat: null,
  state: [190, 142, 14],
  riser: 238,
  wire: 251,
});
/** 横の軸（車輪の中心）の高さと、切り口の図の中の寸法 */
export const AX = 188;
export const XD = 112;
/** 保持弁・減圧弁・ポンプの横の位置と、ブレーキへ出る高さ */
export const X1 = 280;
export const X2 = 172;
export const XP = 82;
export const YJ = 356;
