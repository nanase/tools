/** フォーカシングマスクのページの星の色: 色温度から、白い光の点像の色ごとに掛ける色を作る */

import { starBands } from './color';
import { NB_FULL } from './cond';

/** 色温度 T の星の色（線形 sRGB、輝度 1。6500 K で白）。白い光の点像の色ごとに掛ける */
const colors = new Map<number, [number, number, number]>();
export function colorOf(T: number): [number, number, number] {
  const k = Math.round(T);
  let c = colors.get(k);
  if (!c) {
    const sum: [number, number, number] = [0, 0, 0];
    for (const bd of starBands(k, NB_FULL)) for (let i = 0; i < 3; i++) sum[i] += bd.rgb[i];
    c = sum;
    colors.set(k, c);
  }
  return c;
}
