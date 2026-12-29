/** 走りの記録を、図が時刻だけで描ける形にする: 車輪の回った角と、ブレーキの中の弁・流れ */

import { WHEEL_R } from '@lib/street/car-mesh';
import { type CarRun, type CarShot, drive } from './car';
import type { Road } from './road';
import { QUIT, type Wheel } from './wheel';

/** 弁が動く速さ [1/s] と、図の中の液の矢印の速さ [px/s]。どれも仮の値 */
const SNAP = 260;
const FLOW = { in: 520, out: 700, pump: 420 } as const;
/** リザーバーにたまる速さと、ポンプが抜く速さ [1/s]。どちらも仮の値 */
const FILL = 30;
const DRAIN = 5;

/** ブレーキの中の動き */
export interface Hydraulics {
  /** 保持弁・減圧弁の開き 0〜1 */
  inlet: number;
  outlet: number;
  /** 流れた量（矢印の位置）: ブレーキへ入る・抜ける・ポンプが戻す */
  flowIn: number;
  flowOut: number;
  flowPump: number;
  /** リザーバーにたまった量 0〜1 */
  tank: number;
}
export interface Shot extends CarShot, Hydraulics {
  /** 前輪・後輪の回った角 [rad] */
  ang: number;
  angR: number;
}
export interface Track extends Omit<CarRun, 'shots'> {
  abs: boolean;
  shots: Shot[];
}

/** 圧力の段階ごとの弁。保持弁はふだん開き、減圧弁はふだん閉じている */
export const VALVES: Readonly<Record<Wheel['phase'], { inlet: 0 | 1; outlet: 0 | 1 }>> = {
  up: { inlet: 1, outlet: 0 },
  hold: { inlet: 0, outlet: 0 },
  down: { inlet: 0, outlet: 1 },
};

export function record(road: Road, v0: number, abs: boolean, gate: number | null): Track {
  const run = drive(road, v0, abs, gate),
    h: Hydraulics = { inlet: 1, outlet: 0, flowIn: 0, flowOut: 0, flowPump: 0, tank: 0 };
  let ang = 0,
    angR = 0,
    t = 0,
    pumping = false;
  const shots = run.shots.map((s): Shot => {
    const dt = s.t - t,
      busy = abs && s.v > QUIT,
      to = VALVES[busy ? s.phase : 'up'],
      k = Math.min(1, dt * SNAP);
    t = s.t;
    ang += (s.w * dt) / WHEEL_R;
    angR += (s.wr * dt) / WHEEL_R;
    h.inlet += (to.inlet - h.inlet) * k;
    h.outlet += (to.outlet - h.outlet) * k;
    h.flowIn += dt * FLOW.in * h.inlet;
    h.flowOut += dt * FLOW.out * h.outlet;
    h.tank = Math.max(0, Math.min(1, h.tank + dt * (FILL * h.outlet - DRAIN)));
    /* ポンプは ABS が一度働いてから、止まる間際まで回し続ける */
    if (h.outlet > 0.5) pumping = true;
    if (busy && pumping) h.flowPump += dt * FLOW.pump;
    return { ...s, ...h, ang, angR };
  });
  return { ...run, abs, shots };
}

/** 図の液の流れ */
export interface Stream {
  /** ブレーキへ入る */
  filling: boolean;
  /** ブレーキからリザーバーへ抜ける */
  dumping: boolean;
  /** ポンプがリザーバーから抜く */
  pumping: boolean;
  /** ポンプの液が、閉じた保持弁の手前からマスターシリンダーへ戻る */
  back: boolean;
}
export function streamOf(o: {
  abs: boolean;
  p: number;
  pedal: number;
  phase: Wheel['phase'];
  v: number;
  inlet: number;
  outlet: number;
  tank: number;
}): Stream {
  const filling = o.pedal > 0.02 && o.inlet > 0.5 && o.phase === 'up' && o.p < o.pedal - 0.03 && o.v > 0.05,
    pumping = o.abs && o.tank > 0.03;
  return { filling, dumping: o.abs && o.outlet > 0.4, pumping, back: pumping && o.inlet < 0.5 };
}

/** 等間隔の記録から、時刻 t をはさむ 2 つと、その間の位置を返す */
export function at<T extends { t: number }>(shots: readonly T[], t: number): { a: T; b: T; f: number; i: number } {
  let lo = 0,
    hi = shots.length - 1;
  if (t <= 0) return { a: shots[0], b: shots[0], f: 0, i: 0 };
  if (t >= shots[hi].t) return { a: shots[hi], b: shots[hi], f: 0, i: hi };
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (shots[m].t <= t) lo = m;
    else hi = m;
  }
  const a = shots[lo],
    b = shots[hi];
  return { a, b, f: (t - a.t) / Math.max(1e-6, b.t - a.t), i: lo };
}
