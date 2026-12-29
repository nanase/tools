/** シリアル通信のページ（I2C・SPI など）の波形の図が共有する、時間軸の計算。波形そのものの描画はページごとに持つ */

import { clampLoWins } from '../num/clamp';

/** 拡大の範囲の決め方: 幅 px に 1 クロックを目安に、min〜max クロックを映す */
export interface ZoomSpan {
  px: number;
  min: number;
  max: number;
}

/** 拡大の範囲。今の位置は左から 55 % に置く。T は 1 クロックの時間 */
export function zoomWin(T: number, pt: number, w: number, z: ZoomSpan): { tA: number; tB: number } {
  const span = clampLoWins(Math.round(w / z.px), z.min, z.max) * T,
    tA = pt - span * 0.55;
  return { tA, tB: tA + span };
}

/** 全体の図で押した位置の時刻。波形は左に left px の余白を取り、右に 8 px の余白を取る */
export function timeAtX(c: HTMLCanvasElement, dur: number, clientX: number, left: number): number {
  const r = c.getBoundingClientRect();
  return clampLoWins((clientX - r.left - left) / (r.width - left - 8), 0, 1) * dur;
}
