/** 図の選択肢の名前と、映像に重ねる 1 文 */
import type { BoxId } from './model';

export const BOX_NAME = {
  twoway: '2 ウェイ',
  bare: '箱なし',
  board: '平面バッフル',
  small: '密閉型 5 L',
  large: '密閉型 40 L',
  reflex: 'バスレフ型',
  phone: 'スマートフォン',
} as const satisfies Record<BoxId, string>;
export const BOX_SAY: Readonly<Record<BoxId, string>> = {
  twoway: 'ポートが低音を補い高音はツイータが出す',
  bare: '後ろの音が前へ回り低音を打ち消す',
  board: '板が回り道を延ばし低音が残る',
  small: '中の空気が硬いばねになり低音が減る',
  large: '後ろの音を閉じ込め低音まで出る',
  reflex: '後ろの音の向きをそろえポートから出す',
  phone: '振動板が小さく低音はほとんど出ない',
};

/** ユニットに流す電流 */
export const FEEDS = [
  ['slow', 'ゆっくり 5 Hz'],
  ['sound', '音の電流'],
  ['plus', '電池 3 V'],
  ['minus', '電池を逆向き'],
] as const;
export type Feed = (typeof FEEDS)[number][0];
export const FEED_SAY: Readonly<Record<Feed, string>> = {
  slow: '電流が逆になるとコーンを動かす力も逆になる',
  sound: '速い電流にはコーンが遅れて付いていく',
  plus: '電流が一定だとコーンは前に出たまま',
  minus: '電流が逆ならコーンは奥へ動く',
};
