/** 音の高さの名前と、「かめで響く音の強さ」のグラフの目盛り */
import { clamp } from '@lib/num/clamp';

const NAMES = ['ド', 'ド♯', 'レ', 'ミ♭', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'シ♭', 'シ'];
/** 平均律でいちばん近い音の名前（A = 440 Hz） */
export function noteOf(f: number): string {
  const m = Math.round(69 + 12 * Math.log2(f / 440));
  return NAMES[((m % 12) + 12) % 12];
}
/** 穴での強さを、グラフの高さ 0〜1 にする。1 滴の強い音が 1 の近くで、その 1/2500 が 0 */
export const level = (a: number): number => clamp(1 + Math.log10(Math.max(1e-12, a)) / 3.4, 0, 1);
/** グラフの左端と右端の周波数 [Hz]。横は対数の目盛り */
export const F0 = 400,
  F1 = 4600;
/** 周波数 f の横の位置（左端が 0、右端が 1） */
export const fx = (f: number): number => Math.log(f / F0) / Math.log(F1 / F0);
