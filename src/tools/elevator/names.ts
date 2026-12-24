/** 画面に出す名前 */
import type { Method } from './lift';

export const NAME: Readonly<Record<Method, string>> = {
  near: 'いちばん近い箱',
  eta: '早く着く箱',
  zone: '階ごとに分担',
  dest: '行き先でまとめる',
};
export const LETTER = 'ABCDEF';
/** 階 f（0 が 1 階）の数字 */
export const floorName = (f: number): string => String(f + 1);

/** 割り当て方の説明。split は低い階を受け持つ箱が行く、いちばん上の階 */
export function noteOf(m: Method, split: number): string {
  if (m === 'near') return '呼ばれた階にいちばん近い箱を送ります。途中で止まる回数は数えません。';
  if (m === 'eta') return '途中で止まる時間も数えて早く着く箱を送ります。遅れそうなら別の箱に替えます。';
  if (m === 'zone')
    return `1 階から乗る人を ${floorName(split)} 階まで行く箱と ${floorName(split + 1)} 階から上へ行く箱に分けます。`;
  return '乗る前に行き先を聞いて同じ階へ行く人を同じ箱に集めます。';
}
