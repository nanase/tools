/** フォーカシングマスクのページの表示の文言と書式: 計算結果の値・グラフの凡例・拡大の倍率 */

import type { MaskKind } from './mask';
import { sig } from './params';

/** 計算結果の値（末尾の 0 を残す）と単位 */
export const rv = (s: string, u: string) => `${s}<span class="u">${u}</span>`;
export const DASH = '—';
/** 有効数字 3 桁、符号つき */
export const sg3 = (v: number) => (v > 0 ? '+' : '') + sig(v, 3, true);
/** グラフの CH1 の凡例（マスクごと。空ならその凡例を隠す） */
export const GP_L1: Record<MaskKind, string> = {
  none: '',
  bahtinov: 'CH1 中央の光条のずれ e（µm）',
  tri: 'CH1 3 組の光条のずれ（µm、実線・破線・点線）',
  carey: 'CH1 2 つの X の間隔（µm）',
  hartmann: 'CH1 穴の像の間隔（µm）',
  scheiner: 'CH1 穴の像の間隔（µm）',
  jwst: '',
  image: '',
};
/** 拡大の倍率の表示（1 未満は有効数字 2 桁） */
export const zoomText = (z: number) => (z < 1 ? sig(z, 2) : z < 10 ? z.toFixed(1) : z.toFixed(0));
