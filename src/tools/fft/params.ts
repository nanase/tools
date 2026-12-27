/** FFT のページの入力の定義（点の数・再生速度） */

/** 図の点の数 */
export const NS = [4, 8, 16] as const;
/** 再生の 1× で 1 秒に進むバタフライの数。並べ替えはこの半分（全部の行が動くので） */
export const BASE = 0.75;
/** 再生速度 [値, 表示] */
export const SPEEDS = [
  [1, '1×'],
  [4, '4×'],
  [16, '16×'],
] as const;
