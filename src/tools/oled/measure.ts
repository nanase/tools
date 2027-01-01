/**
 * table.json の作り方。電圧ごとに電子と正孔の動きを 150 秒ぶん計算し、電流と光った割合を数える。
 * 乱数の始まりを変えた 4 回を合わせる。ページでは使わず、層の値を変えたときに作り直すために残す
 */
import { device, drive } from './device';
import { Hop } from './hop';
import type { Kind } from './pixel';

/** 落ち着くまでの、数えない時間と、1 回の長さ [s] */
const [SETTLE, LENGTH] = [25, 150];
const DT = 1 / 60;

/** 電圧 v [V] のときの、1 秒に流れる電子の数と、そのうち発光層で光になった割合 */
export function measure(kind: Kind, htl: boolean, etl: boolean, v: number, runs = 4): [number, number] {
  let [light, all, time] = [0, 0, 0];
  for (let run = 0; run < runs; run++) {
    const h = new Hop(device(kind, htl, etl));
    for (let i = 0; i < run * 977; i++) h.rnd();
    drive(h, v);
    for (let i = 0; i < 60 * LENGTH; i++) {
      const ev = h.step(DT);
      if (i < 60 * SETTLE) continue;
      time += DT;
      all += ev.length;
      light += ev.filter((e) => e.k === 'light').length;
    }
  }
  return [+(all / time).toFixed(2), all ? +(light / all).toFixed(2) : 0];
}
