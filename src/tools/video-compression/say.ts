/** 画面の文言のうち、ページ（.astro）とスクリプトの両方で使うもの */
import { comma } from '@lib/num/format';
import type { Method } from './codec';

/** 記録するデータの映像で選べる記録方法 */
export type Mode = Exclude<Method, 'intra'>;
export const NAME: Readonly<Record<Mode, string>> = {
  diff: '動き補償なし',
  mc: '動き補償',
};
export const HOW: Readonly<Record<Mode, string>> = {
  mc: '前のコマをずらしてコピーし、残差だけを記録します。',
  diff: '前のコマをそのままコピーし、残差だけを記録します。',
};
/** データ量のバーの青緑の凡例。動き補償なしではベクトルを記録しない */
export const MV_KEY: Readonly<Record<Mode, string>> = { mc: '動きベクトルなど', diff: 'ブロックの種類' };
export const UNREAD = '映像を読み込めません。場面を選び直してください。';
export const UNSENT = '動画は送信しません';
/** KB の数字。小さい値は小数第 1 位まで */
export const kb = (b: number): string => (b < 10240 ? (b / 1024).toFixed(1) : comma(Math.round(b / 1024)));
