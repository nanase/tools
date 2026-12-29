/** VVVF のページの入力の定義 */
import { linList } from '@lib/num/eseries';
import { signedSig3 as dB, type ParamDef, sigText as sig } from '@lib/ui/param-def';
import { CARS, type CarId } from './cars';

export type PKey = 'forceMix' | 'vol' | 'roadDb' | 'brakeDb';

export const PARAMS: (ParamDef & { k: PKey })[] = [
  {
    k: 'forceMix',
    nm: '磁力の割合',
    sym: '',
    name: '磁力の割合',
    sub: '線間電圧（モータの線の間の電圧）の音と磁力の音の混合比。0 % は線間電圧だけ、100 % は磁力だけ',
    unit: '%',
    min: 0,
    max: 100,
    v: 50,
    ph: '例 50',
    list: linList(0, 100, 5),
    jump: 2,
    sign: 'nonneg',
    notation: 'plain',
    inputmode: 'decimal',
    format: { input: (v) => sig(v, 3), step: (v) => sig(v, 3), text: (v) => `${sig(v, 3)} %` },
    bad: '数値を入力してください（例: 50）。',
    pre: [
      [0, '0'],
      [25, '25'],
      [50, '50'],
      [75, '75'],
      [100, '100'],
    ],
  },
  {
    k: 'vol',
    nm: '音量',
    sym: '',
    name: '音量',
    sub: '',
    unit: 'dB',
    min: -60,
    max: 0,
    v: -14,
    ph: '例 -12',
    list: linList(-60, 0, 1),
    jump: 6,
    sign: 'any',
    notation: 'plain',
    inputmode: 'decimal',
    format: { input: (v) => sig(v, 3), view: dB, step: dB, text: (v) => `${dB(v)} dB` },
    bad: '数値を入力してください（例: -12）。',
    pre: [
      [-30, '−30'],
      [-20, '−20'],
      [-12, '−12'],
      [-6, '−6'],
    ],
  },
  {
    k: 'roadDb',
    nm: '走行音の音量',
    sym: '',
    name: '走行音の音量',
    sub: 'VVVF の音との割合',
    unit: 'dB',
    min: -30,
    max: 6,
    v: -6,
    ph: '例 -6',
    list: linList(-30, 6, 1),
    jump: 6,
    sign: 'any',
    notation: 'plain',
    inputmode: 'decimal',
    format: { input: (v) => sig(v, 3), view: dB, step: dB, text: (v) => `${dB(v)} dB` },
    bad: '数値を入力してください（例: -6）。',
    pre: [
      [-12, '−12'],
      [-6, '−6'],
      [-3, '−3'],
      [0, '0'],
    ],
  },
  {
    k: 'brakeDb',
    nm: 'ブレーキ音の音量',
    sym: '',
    name: 'ブレーキ音',
    sub: '停車前に車輪が「キーー」と鳴く音',
    unit: 'dB',
    min: -30,
    max: 6,
    v: 0,
    ph: '例 0',
    list: linList(-30, 6, 1),
    jump: 6,
    sign: 'any',
    notation: 'plain',
    inputmode: 'decimal',
    format: { input: (v) => sig(v, 3), view: dB, step: dB, text: (v) => `${dB(v)} dB` },
    bad: '数値を入力してください（例: 0）。',
    pre: [
      [-12, '−12'],
      [-6, '−6'],
      [0, '0'],
      [6, '+6'],
    ],
  },
];

type Opt = readonly (readonly [string, string] | readonly [string, string, string])[];
export const CAR_IDS = Object.keys(CARS) as CarId[];
export const ROAD: Opt = [
  ['1', 'あり'],
  ['0', 'なし'],
];
/** 手動の段: [段, 名前, 種類] */
export const LEVERS = [
  [3, '加速 3', 'p'],
  [2, '加速 2', 'p'],
  [1, '加速 1', 'p'],
  [0, '惰行', 'n'],
  [-1, 'ブレーキ 1', 'b'],
  [-2, 'ブレーキ 2', 'b'],
  [-3, 'ブレーキ 3', 'b'],
] as const;
export const MOTOR_OPT: Opt = [
  ['off', 'なし'],
  ['soft', '弱い'],
  ['strong', '強い'],
];
export const ECHO_OPT: Opt = [
  ['off', 'なし'],
  ['ground', '地上', '短く薄い反射'],
  ['tunnel', 'トンネル', '長い残響。走行音も大きい'],
];
export const RAIL_OPT: Opt = [
  ['0', 'なし', '継ぎ目の音なし'],
  ['25', '25 m', '定尺レール'],
  ['200', '200 m', 'ロングレール'],
];
export const SEAT_OPT: Opt = [
  ['end', '連結部寄り', '近くの 2 つの台車がはっきり聞こえる'],
  ['mid', '車両の中央', '前後の台車が同じくらいに聞こえる'],
];
export const EQUIP_OPT: Opt = [
  ['1', 'あり'],
  ['0', 'なし'],
];
export const ST_OPT: Opt = [
  ['1', 'あり'],
  ['0', 'なし'],
];
