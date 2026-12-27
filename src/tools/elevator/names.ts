/** 画面に出す名前 */
import type { Method } from './lift';

export const NAME: Readonly<Record<Method, string>> = {
  near: '最も近いかご',
  eta: '早く着くかご',
  zone: '階ごとに分担',
  dest: '行き先でまとめる',
};
export const LETTER = 'ABCDEF';
/** 階 f（0 が 1 階）の数字 */
export const floorName = (f: number): string => String(f + 1);

/** 割り当て方の説明。split は低い階を担当するかごが行く、いちばん上の階 */
export function noteOf(m: Method, split: number): string {
  if (m === 'near')
    return '離れていくかごを後回しにして、呼ばれた階に近いかごを送ります。途中で止まる回数は数えません。';
  if (m === 'eta')
    return '途中で止まる時間も含めて早く着くかご（人が乗る箱）を送ります。遅れそうなら別のかごに替えます。';
  if (m === 'zone')
    return `1 階から乗る人を ${floorName(split)} 階まで行くかごと ${floorName(split + 1)} 階から上へ行くかごに分けます。`;
  return '乗る前に行き先を聞いて同じ階へ行く人を同じかごに集めます。';
}
