/** 図とグラフに出す電圧・電流・抵抗・倍率の文字 */
import { minus } from '@lib/num/format';

/** d は小数の桁数。丸めて 0 になる値に − を付けない */
export const voltText = (v: number, d = 1): string => `${minus((Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d))} V`;
export function ampText(i: number): string {
  const a = Math.abs(i),
    put = (v: number, d: number, unit: string): string => `${minus(v.toFixed(d))} ${unit}`;
  if (a < 5e-8) return '0 mA';
  if (a < 99.5e-6) return put(i * 1e6, a < 9.95e-6 ? 1 : 0, 'µA');
  return put(i * 1e3, a < 9.95e-3 ? 2 : a < 99.5e-3 ? 1 : 0, 'mA');
}
export const ohmText = (r: number): string =>
  r < 1e6 ? `${Math.round(r / 1000)} kΩ` : `${Number((r / 1e6).toFixed(2))} MΩ`;
/** 10 倍に満たない間だけ、小数を 1 桁出す */
export const timesText = (x: number): string => `${x < 9.95 ? x.toFixed(1) : Math.round(x)} 倍`;
