/** 数値の行 */
import { outVol } from '@lib/music/play-params';
import { linDef, type ParamDef, rangeFix } from '@lib/ui/param-def';
import { HANG } from './tone';

const row = <K extends string>(
  k: K,
  name: string,
  sub: string,
  o: Pick<ParamDef, 'unit' | 'min' | 'max' | 'v'> & { step: number; big: number },
): ParamDef & { k: K } => ({
  ...linDef({ k, nm: name, sym: '', name, sub, ph: `例 ${o.v}`, notation: 'plain', ...o }),
  k,
});
/** 「1 本の管」の行 */
export type LabKey = 'len' | 'hit' | 'hang';
const len = row('len', '長さ', '短いほど高い音になります。', {
  unit: 'cm',
  min: 70,
  max: 165,
  v: 144.8,
  step: 0.5,
  big: 5,
});
/** 楽器の管と同じ長さも入力できるよう、確定する値は 1 mm の単位にする */
export const LEN = { ...len, fix: rangeFix(len.min, len.max, (v) => `${v} cm`, 0.1) };
export const HIT = row('hit', '叩く位置', '管の長さに対する、上端からの距離の割合です。楽器では上端を叩きます。', {
  unit: '%',
  min: 0,
  max: 100,
  v: 0,
  step: 0.5,
  big: 5,
});
export const HANGAT = row(
  'hang',
  '吊す位置',
  '管の長さに対する、上端からの距離の割合です。節がこの位置に近い部分音ほど余韻が長くなります。',
  { unit: '%', min: 1, max: 50, v: HANG * 100, step: 0.5, big: 5 },
);
export const VOL0 = -16;
export const VOL = { ...outVol(VOL0), sub: 'スピーカの出力レベルです。' };
export const DIST = row(
  'dist',
  '聴く位置',
  '楽器から聴く人までの距離です。遠いほど部屋の響きの割合が大きくなります。',
  { unit: 'm', min: 0.5, max: 30, v: 2, step: 0.5, big: 2 },
);
