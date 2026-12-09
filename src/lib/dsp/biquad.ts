/**
 * 双2次フィルタ（Audio EQ Cookbook）の係数。biquad ページの解析と thunder の地形のフィルタが使う。
 * DOM に依存しない
 */

export type FilterType =
  | 'lowpass'
  | 'highpass'
  | 'bandpass'
  | 'bandstop'
  | 'lowshelf'
  | 'highshelf'
  | 'peaking'
  | 'allpass';

/** [b0, b1, b2, a0, a1, a2] */
export type Coef = [number, number, number, number, number, number];

export function coef(type: FilterType, fs: number, fc: number, q: number, gain: number): Coef {
  const w = (2 * Math.PI * fc) / fs,
    c = Math.cos(w),
    s = Math.sin(w),
    al = s / (2 * q);
  const A = 10 ** (gain / 40),
    be = Math.sqrt(A) / q;
  switch (type) {
    case 'lowpass':
      return [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al];
    case 'highpass':
      return [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al];
    case 'bandpass':
      return [al, 0, -al, 1 + al, -2 * c, 1 - al];
    case 'bandstop':
      return [1, -2 * c, 1, 1 + al, -2 * c, 1 - al];
    case 'lowshelf':
      return [
        A * (A + 1 - (A - 1) * c + be * s),
        2 * A * (A - 1 - (A + 1) * c),
        A * (A + 1 - (A - 1) * c - be * s),
        A + 1 + (A - 1) * c + be * s,
        -2 * (A - 1 + (A + 1) * c),
        A + 1 + (A - 1) * c - be * s,
      ];
    case 'highshelf':
      return [
        A * (A + 1 + (A - 1) * c + be * s),
        -2 * A * (A - 1 + (A + 1) * c),
        A * (A + 1 + (A - 1) * c - be * s),
        A + 1 - (A - 1) * c + be * s,
        2 * (A - 1 - (A + 1) * c),
        A + 1 - (A - 1) * c - be * s,
      ];
    case 'peaking':
      return [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A];
    case 'allpass':
      return [1 - al, -2 * c, 1 + al, 1 + al, -2 * c, 1 - al];
  }
}
