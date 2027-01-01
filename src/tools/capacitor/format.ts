/** 図と入力欄に出す数値の書き方 */
import { minus } from '@lib/num/format';

/** 電圧。小数 1 桁 */
export const voltText = (v: number): string => `${minus((Math.abs(v) < 0.05 ? 0 : v).toFixed(1))} V`;
/** 電流。1 A 未満は mA */
export function ampText(i: number): string {
  const a = Math.abs(i);
  if (a < 5e-7) return '0 mA';
  if (a >= 1) return `${minus(i.toFixed(2))} A`;
  return `${minus((i * 1000).toFixed(a < 0.01 ? 2 : a < 0.1 ? 1 : 0))} mA`;
}
/** 静電容量。u は µF で、1000 µF 以上も mF にしない */
export const capText = (u: number): string => `${u} µF`;
export const ohmText = (r: number): string => (r >= 1000 ? `${r / 1000} kΩ` : `${r} Ω`);
