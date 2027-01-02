/** 電子部品のページの、図に入れる範囲。狭い図は幅 340、広い図はその WIDE 倍の回路図を収める */
import type { Frame } from './view';

/** 広い図で、部品の間を広げる倍率 */
export const WIDE = 1.72;
/** 大きさ w × h [px] の図に、回路図の上の端 head から下の端 foot までを収める。wide なら横に長い回路図にする */
export function frameOf(wide: boolean, w: number, h: number, foot: number, head = 0): Frame {
  const W = 340 * (wide ? WIDE : 1),
    hh = Math.max((foot - head) / 2, ((W / 2 + 8) * h) / w),
    hw = (hh * w) / h,
    [cx, cy] = [W / 2, (foot + head) / 2];
  return {
    cx,
    cy,
    hw,
    hh,
    fit: [0, head + 4, W, foot - 4],
    board: [cx - hw - 60, cy - hh - 40, cx + hw + 60, cy + hh + 60],
    least: 0.66,
  };
}
