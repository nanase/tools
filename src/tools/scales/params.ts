import { outVol } from '@lib/music/play-params';
import { linDef } from '@lib/ui/param-def';
export const TEMPO = linDef({
  k: 'tempo',
  nm: '速さ',
  sym: '',
  name: '速さ',
  sub: '',
  unit: '%',
  min: 50,
  max: 160,
  v: 100,
  step: 5,
  big: 25,
  ph: '例 80',
  notation: 'plain',
  pre: [],
});
export const VOL = { ...outVol(-14), sub: 'スピーカへ出す大きさ' };
export const TIMBRES = [
  ['string', '弦をはじく'],
  ['pipe', '笛'],
  ['sine', '純音'],
] as const;
/** 旋律を 1 回鳴らし終えた後の音階 */
export const REPEAT = [
  ['same', '同じ音階'],
  ['vs', '長音階と交互'],
  ['next', '次の音階へ'],
] as const;
export const LOW = [
  ['off', '旋律だけ'],
  ['on', '鳴らし続ける'],
] as const;
