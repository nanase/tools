/** 続けて走る列車の、最短の発車間隔 */
import { brake, DEC, LAG, LENGTH, LIMIT, MARGIN, SIGHT, STOPS, TRAIN } from './line';
import type { Leg } from './net';
import { type Mode, REC, type Track } from './sim';

/**
 * 先行列車にじゃまされずに走れる、最短の発車間隔 [s]。
 * どの列車も、ほかの列車がいないときの走り free（駅では停車時間と余裕だけ止まる）を同じ間隔でくり返すとする。
 * 位置ごとに「後続列車が速さを落とし始める時刻」と「先行列車がそこを空ける時刻」の差を求め、その最大を取る
 */
export function minHeadway(leg: Leg, free: Track, mode: Mode): number {
  const { p: x, v } = free,
    { at, shown } = leg,
    last = x.length - 1;
  /** 位置 p を前頭が越える時刻（停車位置なら発車の後） */
  const pass = (p: number): number => {
    let lo = 0,
      hi = last;
    if (p >= x[hi]) return Number.NaN;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (x[m] <= p) lo = m;
      else hi = m;
    }
    return (lo + (p - x[lo]) / Math.max(1e-6, x[hi] - x[lo])) * REC;
  };
  let best = 0;
  /** clear に空く所へ、後続列車が act に差し掛かる */
  const need = (clear: number, act: number): void => {
    if (Number.isFinite(clear)) best = Math.max(best, clear + LAG - act);
  };
  if (mode === 'moving') {
    for (let i = 0; i <= last && x[i] <= LENGTH; i++) need(pass(x[i] + brake(v[i]) + MARGIN + TRAIN), i * REC);
    return best;
  }
  for (let s = 1; s < at.length - 2 && at[s] <= LENGTH; s++) {
    const enter = x.findIndex((p) => p >= at[s]);
    if (enter < 0) break;
    let top = 0;
    for (let i = enter; i <= last && x[i] < at[s + 1]; i++) top = Math.max(top, v[i]);
    /* 駅の出発信号なら、その駅の番号 */
    const home = STOPS.findIndex((q) => at[s] - q === 15);
    for (let j = s; j < at.length - 1; j++) {
      const a = shown[j][j - s] ?? 4,
        u = LIMIT[a];
      if (u >= top - 0.3) break;
      const clear = pass(at[j + 1] + TRAIN);
      /* 発車を待つだけなら、発車の時刻までに開けばよい */
      if (home >= 0 && !a) {
        need(clear, free.dep[home] - free.t0);
        continue;
      }
      const p = a ? at[s] : at[s] - MARGIN,
        act = x.findIndex(
          (q, i) => (at[s] - q < SIGHT && q <= p && v[i] ** 2 > u * u + 2 * DEC * (p - q) + 0.6) || q >= p,
        );
      need(clear, (act < 0 ? enter : act) * REC);
    }
  }
  return best;
}
