/** 配線の発熱のページの図へ渡す画面の状態の型。時間軸の `TMap` は time.ts、空気の粒の `Particle` は particles.ts にある */

import type { Bal } from './sim';
import type { TMap } from './time';

/** 基板の計算の記録（ワーカーから届いた分） */
export interface BoardRec {
  times: number[];
  frames: Float32Array[];
  R: number[];
  /** 流れている電流 [A]（各時刻） */
  Ion: number[];
  maxT: number[];
  bal: Bal[];
  /** 最初の銅箔と、そのセルの番号。cutAt はセルが溶けた時刻（溶けていなければ Infinity） */
  cu: Uint8Array;
  idx: Int32Array;
  cutAt: Float64Array;
  /** パッドの間が切れた時刻と、電流を止めた時刻 */
  tOpen: number | null;
  tOff: number | null;
  V: Float64Array;
  sq: Float64Array;
  tEff: number;
  dl: number;
  t: number;
  done: boolean;
}
export interface Ctx {
  Ta: number;
  /** 色の目盛りの上限 [°C]（「現在の最高」では現在の時刻の最高）と、記録全体の最高 */
  top: number;
  topAll: number;
  /** 再生位置 [s]、再生の時間軸、グラフの時間軸 */
  pt: number;
  tm: TMap;
  gm: TMap;
  T: Float32Array;
  /** 今の時刻に近い記録の番号 */
  i: number;
  /** 融点・耐熱など、グラフに引く線 [°C, 名前] */
  limits: [number, string][];
  /** 経過の割合を考えた空気の粒の進み [s]（実時間） */
  dt: number;
}
export interface WireOpt {
  shape: 'round' | 'rect';
  d: number;
  t: number;
  surf: string;
  ends: 'sink' | 'free';
  /** 今の電流 [A]（パルスの後は 0）と周波数 */
  I: number;
  f: number;
  wind: number;
}
