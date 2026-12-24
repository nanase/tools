/** 入力の行の定義 */
import { linDef, type ParamDef } from '@lib/ui/param-def';

/** 息の強さ [%]。100 % が、押さえている運指のちょうどの息（breath.ts） */
export const STRENGTH: ParamDef = linDef({
  k: 'st',
  nm: '息の強さ',
  sym: '',
  name: '息の強さ',
  sub: '100 % でほぼちょうどの高さ',
  unit: '%',
  min: 30,
  max: 400,
  v: 100,
  step: 5,
  big: 20,
  ph: '例 120',
  notation: 'plain',
  inputmode: 'decimal',
  pre: [
    [60, '弱い'],
    [100, 'ちょうど'],
    [200, '強い'],
  ],
});
/** 聴く位置 [m] */
export const DIST: ParamDef = linDef({
  k: 'dist',
  nm: 'r',
  sym: '<i>r</i>',
  name: '聴く位置',
  sub: '楽器から聴く人までの距離（遠いほど部屋の響きが大きい）',
  unit: 'm',
  min: 1,
  max: 30,
  v: 5,
  ph: '例 8',
  step: 0.5,
  big: 2,
});
/** 音量の既定値 [dB]（lib/music/play-params.ts の outVol） */
export const VOL0 = -10;
