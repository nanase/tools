/**
 * 鍵盤の図の鍵の並び（DOM に依存しない）: 白鍵を等しい幅で並べ、黒鍵を白鍵の境に置く。
 * ピアノとオルガンの鍵盤の図で使う
 */

import { isBlack } from './note';

/**
 * 鍵 key の横の位置と幅 [x, 幅]。lo〜hi の白鍵を x0〜x1 に等しく並べ、黒鍵は左の白鍵との境を中心に、
 * 白鍵の幅の bw 倍の幅で置く
 */
export function keySpan(lo: number, hi: number, key: number, x0: number, x1: number, bw = 0.58): [number, number] {
  let n = 0,
    wi = 0;
  for (let k = lo; k <= hi; k++)
    if (!isBlack(k)) {
      n++;
      if (k < key) wi++;
    }
  const ww = (x1 - x0) / n;
  if (!isBlack(key)) return [x0 + wi * ww, ww];
  const w = ww * bw;
  return [x0 + wi * ww - w / 2, w];
}
