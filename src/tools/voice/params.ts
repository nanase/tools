/** 入力の行の定義。高さと長さの既定値は話す人で変わる（desk.ts） */
import { linDef, type ParamDef } from '@lib/ui/param-def';

export type VoiceKey = 'f0' | 'len' | 'rate';
type Def = ParamDef & { k: VoiceKey };
const row = (k: VoiceKey, d: Omit<Parameters<typeof linDef>[0], 'k'>): Def => ({ ...linDef({ ...d, k }), k });

export const PITCH = row('f0', {
  nm: 'f',
  sym: '<i>f</i><sub>0</sub>',
  name: '声の高さ',
  sub: '声帯が 1 秒間に開閉する回数',
  unit: 'Hz',
  min: 70,
  max: 500,
  v: 125,
  step: 5,
  big: 25,
  ph: '例 200',
  notation: 'plain',
  inputmode: 'decimal',
  pre: [
    [125, '男性'],
    [230, '女性'],
    [300, '子ども'],
  ],
});
export const LENGTH = row('len', {
  nm: 'L',
  sym: '<i>L</i>',
  name: '声道の長さ',
  sub: '声帯から唇まで',
  unit: 'cm',
  min: 10,
  max: 20,
  v: 16.8,
  step: 0.2,
  big: 1,
  ph: '例 14.6',
  notation: 'plain',
  inputmode: 'decimal',
  pre: [
    [12, '子ども'],
    [14.6, '女性'],
    [16.8, '男性'],
  ],
});
export const RATE = row('rate', {
  nm: 'r',
  sym: '<i>r</i>',
  name: '話す速さ',
  sub: '1 秒に話す拍の数',
  unit: '/秒',
  min: 1,
  max: 9,
  v: 6,
  step: 0.5,
  big: 1,
  ph: '例 3',
  notation: 'plain',
  inputmode: 'decimal',
  pre: [
    [1.5, 'ゆっくり'],
    [6, '会話'],
    [8, '早口'],
  ],
});
/** 音量の既定値 [dB]。ほかのページと同じ大きさに聞こえるように決めた（bun run loudness voice） */
export const VOL0 = -10;
