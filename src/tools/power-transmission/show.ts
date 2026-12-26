/** 計算した値の、画面での表し方（損失の色と、数の桁） */

/** 色の境目。t は損失の割合の対数で、0 が 0.5 % 以下、0.5 が 5 %、1 が 50 % 以上 */
const STOPS: readonly [t: number, rgb: readonly [number, number, number]][] = [
  [0, [72, 178, 205]],
  [0.5, [240, 207, 99]],
  [0.75, [255, 146, 72]],
  [1, [240, 78, 62]],
];
/** 損失の割合に合わせた色（0〜255）。青から黄を通って赤へ */
export function rgb(lost: number): [number, number, number] {
  const t = Math.min(1, Math.max(0, Math.log(Math.max(lost, 1e-9) / 0.005) / Math.log(100)));
  let k = 1;
  while (k < STOPS.length - 1 && STOPS[k][0] < t) k++;
  const [a, p] = STOPS[k - 1],
    [b, q] = STOPS[k],
    u = (t - a) / (b - a);
  return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u];
}
export const tint = (lost: number): string => `rgb(${rgb(lost).map(Math.round).join(' ')})`;

const comma = (v: number): string => v.toLocaleString('ja-JP');
export const watt = (w: number): string => {
  if (w >= 99_950) return `${comma(Math.round(w / 1000))} kW`;
  if (w >= 9995) return `${(w / 1000).toFixed(1)} kW`;
  if (w >= 9.95) return `${comma(Math.round(w))} W`;
  return `${w.toFixed(w >= 0.995 ? 1 : 2)} W`;
};
/** 割合を百分率の数字にする。小さいほど桁を増やす */
export const percent = (x: number): string => {
  const p = x * 100;
  if (p <= 0) return '0';
  if (p < 0.0001) return '<0.0001';
  /* 電力が届いているのに、丸めて 100 % にしない */
  if (p >= 99.5 && p < 100) return (Math.floor(p * 10) / 10).toFixed(1);
  if (p >= 9.95) return p.toFixed(0);
  if (p >= 0.995) return p.toFixed(1);
  if (p >= 0.0995) return p.toFixed(2);
  return p.toFixed(p >= 0.00995 ? 3 : 4);
};
export const amp = (i: number): string => i.toFixed(i >= 99.95 ? 0 : i >= 0.995 ? 1 : 2);
/** 家の電圧が 100 V を少し下回るときだけ、小数を 1 桁出す */
export const volt = (v: number): string => (v > 90 && v < 99.95 && v % 1 > 0.05 ? v.toFixed(1) : comma(Math.round(v)));
export const dist = (km: number): string =>
  km < 0.9995 ? `${comma(Math.round(km * 1000))} m` : `${comma(km < 9.95 ? Number(km.toFixed(2)) : Math.round(km))} km`;
