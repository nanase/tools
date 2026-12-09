/** 周波数特性の振幅の縦軸（1 div あたりの dB）の選び方 */

/** 振幅の縦軸の 1 div あたり [dB] の候補 */
export const DB_DIVS: readonly number[] = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50];

/**
 * 下端 bottom [dB] から rows div で、最大が need [dB] まで入る最小の 1 div あたり [dB]。
 * 候補に収まらなければ 10 dB 単位に切り上げる
 */
export function dbPerDiv(need: number, bottom: number, rows: number): number {
  return DB_DIVS.find((d) => bottom + rows * d >= need) ?? Math.ceil((need - bottom) / (rows * 10)) * 10;
}
