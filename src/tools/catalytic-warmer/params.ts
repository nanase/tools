/** 白金触媒カイロのページの入力の定義 */
import { type ParamDef, sigText as sig } from '@lib/ui/param-def';
import { PLACES, type Place } from './sim';

export type PKey = 'vol';

export const VIEW_OPT = [
  ['sec', '断面'],
  ['out', '外観'],
] as const;
export const KIND_OPT = [
  ['pt', '白金触媒カイロ'],
  ['fe', '使い捨てカイロ'],
] as const;
export const PLACE_OPT = (Object.keys(PLACES) as Place[]).map((k) => [k, PLACES[k].name] as const);
/** 時間の進む速さ（実際の時間に対する倍率） */
export const SPEED_OPT = [
  ['1', '等速'],
  ['10', '10 倍'],
  ['60', '60 倍'],
  ['600', '600 倍'],
] as const;

export const PARAMS: (ParamDef & { k: PKey })[] = [
  {
    k: 'vol',
    nm: '袋に残す空気',
    sym: '',
    name: '袋に残す空気',
    sub: '袋を閉じたときに中に残る空気の量',
    unit: 'L',
    min: 0.1,
    max: 2,
    v: 0.25,
    ph: '例 0.25',
    list: [0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.7, 1, 1.5, 2],
    log: true,
    jump: 3,
    snap: true,
    notation: 'plain',
    inputmode: 'decimal',
    format: { input: (v) => sig(v, 3), step: (v) => sig(v, 3), text: (v) => `${sig(v, 3)} L` },
    bad: '数値を入力してください（例: 0.25）。',
    pre: [
      [0.1, '0.1'],
      [0.25, '0.25'],
      [0.5, '0.5'],
      [1, '1'],
      [2, '2'],
    ],
  },
];
