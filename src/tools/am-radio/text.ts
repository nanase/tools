/** 画面に出す数の書き方。DOM に依存しない */

/** 小数 d 桁。負はマイナス記号 */
export const signed = (v: number, d = 0): string => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;

/** 時刻 [時] → 「HH:MM」。24 時は 00:00 */
export function hourText(h: number): string {
  const m = Math.round((((h % 24) + 24) % 24) * 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** 距離の表記。10 km までは小数 1 桁 */
export const kmText = (d: number): string => `${d < 10 ? d.toFixed(1) : Math.round(d)} km`;

/** 電力の表記。1 kW までは小数 1 桁 */
export const kwText = (v: number): string => `${v < 1 ? v.toFixed(1) : v} kW`;
