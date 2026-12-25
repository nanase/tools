/** 画面の文言のうち、ページ（.astro）とスクリプトの両方で使うもの */
import { comma } from '@lib/num/format';
import type { Method } from './codec';
import { RAW } from './scenes';

/** 書くデータの映像で選べる書き方 */
export type Mode = Exclude<Method, 'intra'>;
export const NAME: Readonly<Record<Method, string>> = {
  intra: 'すべて I フレーム',
  diff: '同じ場所との差',
  mc: '動き補償の残差',
};
export const HOW: Readonly<Record<Mode, string>> = {
  mc: '前のコマのブロックをずらして写し、合わなかった分（残差）だけを書きます。',
  diff: '前のコマの同じ場所と比べ、違う分だけを書きます。カメラが動くと画面の全体に差が出ます。',
};
export const UNREAD = '映像を読み込めませんでした。通信の状態を確かめて、場面を選び直してください。';
/** KB の数字。小さい値は小数第 1 位まで */
export const kb = (b: number): string => (b < 10240 ? (b / 1024).toFixed(1) : comma(Math.round(b / 1024)));
export const rawText = (n: number): string => `${n} コマの合計と、圧縮前（${kb(n * RAW)} KB）に対する割合`;
