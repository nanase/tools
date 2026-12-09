/**
 * 対数の周波数軸（DOM に依存しない）: 周波数 f0〜f1 を窓の幅 w に置く写像と、その逆。
 * 目盛りは log-grid.ts の logGridSvg に x を渡して作る
 */

export interface LogAxis {
  /** 周波数 [Hz] → x */
  x: (f: number) => number;
  /** x → 周波数 [Hz] */
  f: (x: number) => number;
}

/** 周波数 f0〜f1 [Hz] を、幅 w の窓に対数で置く軸 */
export function logAxis(f0: number, f1: number, w: number): LogAxis {
  return {
    x: (f) => (Math.log10(f / f0) / Math.log10(f1 / f0)) * w,
    f: (x) => f0 * (f1 / f0) ** (x / w),
  };
}
