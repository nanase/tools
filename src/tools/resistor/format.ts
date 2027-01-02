/** 図と入力欄に出す数値の書き方 */
import { minus } from '@lib/num/format';

/** 電圧。小数 d 桁 */
export const voltText = (v: number, d = 1): string => `${minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d))} V`;
/** 電流。1 A 未満は mA */
export function ampText(i: number): string {
  const a = Math.abs(i);
  if (a < 5e-7) return '0 mA';
  if (a >= 1) return `${minus(i.toFixed(2))} A`;
  return `${minus((i * 1000).toFixed(a < 0.01 ? 2 : a < 0.1 ? 1 : 0))} mA`;
}
export const ohmText = (r: number): string =>
  r >= 1000 ? `${Number((r / 1000).toPrecision(3))} kΩ` : `${Number(r.toPrecision(3))} Ω`;
export const wattText = (p: number): string => `${p.toFixed(3)} W`;
export const degText = (t: number): string => `${Math.round(t)} ℃`;
