/** フィルムの現像のページの入力の定義 */
import { fixedMinus, linDef, type ParamDef, rangeFix, unitFormat } from '@lib/ui/param-def';
import { T_STD } from './curve';
import type { Course } from './process';

export type PKey = 'ev' | 'c' | 'min';
type Def = ParamDef & { k: PKey };

/* 露出は、増やしたことが分かるように + を付ける */
const EV = unitFormat((v) => (v > 0 ? '+' : '') + fixedMinus(v, 1), 'EV');
export const PARAMS: readonly Def[] = [
  {
    k: 'ev',
    nm: '露出',
    sym: '',
    name: '露出',
    sub: '撮影でフィルムに当てる光の量です。+1 で 2 倍、−1 で半分になります。',
    unit: 'EV',
    min: -4,
    max: 4,
    v: 0,
    ph: '例 +1',
    lin: { step: 0.5, big: 1 },
    sign: 'any',
    notation: 'plain',
    format: EV,
    fix: rangeFix(-4, 4, EV.text as (v: number) => string, 0.5),
    pre: [
      [-3, '−3'],
      [-1, '−1'],
      [0, '0'],
      [1, '+1'],
      [3, '+3'],
    ],
  },
  {
    ...linDef({
      k: 'c',
      nm: '液の温度',
      sym: '<i>T</i>',
      name: '液の温度',
      sub: '現像液の温度です。高いほど現像が速く進みます。標準は 20 °C です。',
      unit: '°C',
      min: 14,
      max: 30,
      v: 20,
      ph: '例 20',
      notation: 'plain',
      step: 0.5,
      big: 2,
      pre: [
        [16, '16'],
        [18, '18'],
        [20, '20'],
        [24, '24'],
        [28, '28'],
      ],
    }),
    k: 'c',
  },
  {
    ...linDef({
      k: 'min',
      nm: '現像の時間',
      sym: '<i>t</i>',
      name: '現像の時間',
      sub: 'フィルムを現像液に浸しておく時間です。',
      unit: '分',
      min: 1,
      max: 24,
      v: T_STD,
      ph: '例 8',
      notation: 'plain',
      step: 0.25,
      big: 1,
      pre: [
        [3, '3'],
        [5, '5'],
        [T_STD, String(T_STD)],
        [12, '12'],
        [20, '20'],
      ],
    }),
    k: 'min',
  },
];
export const COURSES: readonly (readonly [Course, string])[] = [
  ['none', '手順どおり'],
  ['light', '現像中に光が入る'],
  ['nofix', '定着を忘れる'],
  ['fixfirst', '先に定着する'],
];
