/** 画面に出す数値の書式 */
import { LY, V1, YEAR } from './space';

const comma = (v: number): string => Math.round(v).toLocaleString('en-US');
/** 10 未満は小数第 1 位まで、それ以上は整数にする */
const short = (v: number): string => (v < 10 ? v.toFixed(1) : comma(v));

export function distance(km: number): string {
  if (km < 0.9995) return `${Math.round(km * 1000)} m`;
  if (km < 9.95) return `${km.toFixed(1)} km`;
  if (km < 9999.5) return `${comma(km)} km`;
  if (km < 9.995e7) return `${short(km / 1e4)} 万 km`;
  if (km < 3e11) return `${short(km / 1e8)} 億 km`;
  const y = km / LY;
  if (y < 0.1) return `${short(km / 1e12)} 兆 km`;
  return y < 9999 ? `${short(y)} 光年` : `${short(y / 1e4)} 万光年`;
}

export function duration(s: number): string {
  if (s < 9.95) return `${s.toFixed(1)} 秒`;
  if (s < 90) return `${Math.round(s)} 秒`;
  if (s < 5400) return `${Math.round(s / 60)} 分`;
  if (s < 172800) return `${s < 35820 ? (s / 3600).toFixed(1) : Math.round(s / 3600)} 時間`;
  if (s < YEAR) return `${Math.round(s / 86400)} 日`;
  const y = s / YEAR;
  if (y < 9999) return `${short(y)} 年`;
  return y < 9.95e7 ? `${short(y / 1e4)} 万年` : `${short(y / 1e8)} 億年`;
}

/** 速さ。100 km/s 未満は小数第 1 位まで */
export const speed = (v: number): string => (v < 99.95 ? v.toFixed(1) : String(Math.round(v)));

/**
 * 100 km/s 未満の必要な速さを、足りなくならないように 0.1 単位で切り上げる。
 * 第一宇宙速度だけは広く使われる 7.9 にし、打つときに丸める前の値へ戻す（track.ts の exact）
 */
export const enough = (v: number): number => (v > 7.9 && v < V1 + 1e-6 ? 7.9 : Math.ceil(v * 10 - 1e-6) / 10);
/** 必要な速さ。銀河系は仮定で大きく変わるので、10 km/s 単位の概数にする */
export const need = (v: number): string => (v < 100 ? enough(v).toFixed(1) : `約 ${Math.round(v / 10) * 10}`);
