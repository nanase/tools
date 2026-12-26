/** 条件から 2 台の走りを計算する。ページの外（Worker）でも同じものを使う */
import { gateOf } from './car';
import type { Way } from './params';
import { record, type Track } from './record';
import { ROADS, type RoadId } from './road';

/** 走りの条件。v0 はブレーキを掛ける前の速さ [m/s] */
export interface Job {
  road: RoadId;
  way: Way;
  v0: number;
}
/** 1 組の走り */
export interface Trip extends Job {
  /** 障害物までの距離 [m]。なければ null */
  gate: number | null;
  /** ABS なし・ABS あり の順 */
  runs: readonly Track[];
}

export function ride({ road, way, v0 }: Job): Trip {
  const r = ROADS[road],
    gate = way === 'dodge' ? gateOf(r, v0) : null;
  return { road, way, v0, gate, runs: [false, true].map((abs) => record(r, v0, abs, gate)) };
}
