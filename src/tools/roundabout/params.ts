/** ラウンドアバウトのページの入力の定義 */
import { linDef, type ParamDef } from '@lib/ui/param-def';
import { SIZE, SIZE_MAX, SIZE_MIN } from './road';
import type { Flow } from './traffic';
import { EXAMPLES } from './whatif';

export const ARM_NAMES = ['東', '南', '西', '北'] as const;
export const CAR_KEYS = ['east', 'south', 'west', 'north'] as const;
export type PKey = (typeof CAR_KEYS)[number] | 'size' | 'left' | 'right' | 'walkers' | 'bus' | 'bike';
type Def = ParamDef & { k: PKey };

const { cars, walkers } = EXAMPLES.even;

export const SIZE_DEF: Def = {
  ...linDef({
    k: 'size',
    nm: '大きさ',
    sym: '',
    name: '大きさ',
    sub: '環道の外側の直径（外径）です。',
    unit: 'm',
    min: SIZE_MIN,
    max: SIZE_MAX,
    v: SIZE,
    ph: '例 27',
    step: 1,
    big: 5,
    notation: 'plain',
    pre: [
      [27, '27'],
      [32, '32'],
      [40, '40'],
      [50, '50'],
    ],
    inputmode: 'decimal',
  }),
  k: 'size',
};

const share = (k: PKey, name: string, sub: string, v: number, max: number, step: number, pre: number[]): Def => ({
  ...linDef({
    k,
    nm: name,
    sym: '',
    name,
    sub,
    unit: '%',
    min: 0,
    max,
    v,
    ph: `例 ${v}`,
    step,
    big: step * 2,
    sign: 'nonneg',
    notation: 'plain',
    pre: pre.map((x) => [x, String(x)]),
    inputmode: 'decimal',
  }),
  k,
});

export const FLOW_DEFS: readonly Def[] = [
  ...CAR_KEYS.map(
    (k, i): Def => ({
      ...linDef({
        k,
        nm: `${ARM_NAMES[i]}から`,
        sym: '',
        name: `${ARM_NAMES[i]}から`,
        sub: `${ARM_NAMES[i]}の道から入ってくる車の台数です。`,
        unit: '台/時',
        min: 0,
        max: 1000,
        v: cars[i],
        ph: '例 450',
        step: 10,
        big: 100,
        sign: 'nonneg',
        notation: 'plain',
        pre: [0, 250, 450, 620, 900].map((x) => [x, String(x)]),
        inputmode: 'decimal',
      }),
      k,
    }),
  ),
  share('left', '左折', '最初の出口で出る車の割合です。左折と右折の残りは直進します。', 25, 50, 5, [0, 25, 50]),
  share('right', '右折', '環道を 4 分の 3 周して出る車の割合です。', 25, 50, 5, [0, 25, 50]),
  {
    ...linDef({
      k: 'walkers',
      nm: '歩行者',
      sym: '',
      name: '歩行者',
      sub: '横断歩道 1 本を渡る人数です。',
      unit: '人/時',
      min: 0,
      max: 300,
      v: walkers,
      ph: '例 30',
      step: 10,
      big: 50,
      sign: 'nonneg',
      notation: 'plain',
      pre: [0, 30, 100, 200, 300].map((x) => [x, String(x)]),
      inputmode: 'decimal',
    }),
    k: 'walkers',
  },
  share(
    'bus',
    'バス',
    '長さ 10.5 m のバスの割合です。動き出しが遅く、長いすき間が要ります。',
    5,
    20,
    1,
    [0, 5, 10, 20],
  ),
  share('bike', 'バイク', 'バイクの割合です。', 8, 30, 1, [0, 8, 15, 30]),
];

export const flowOf = (v: Readonly<Record<PKey, number>>): Flow => ({
  cars: CAR_KEYS.map((k) => v[k]),
  left: v.left / 100,
  right: v.right / 100,
  bus: v.bus / 100,
  bike: v.bike / 100,
  walkers: v.walkers,
});
