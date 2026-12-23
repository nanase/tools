/** 信号つき交差点のページの入力の定義 */

import type { Unit } from '@lib/num/parse';
import { linDef, type ParamDef } from '@lib/ui/param-def';
import { demandOf, PRESETS } from './presets';
import type { Timing } from './signal';
import type { Flow } from './traffic';

export const ARM_NAMES = ['東', '南', '西', '北'] as const;
export const AXIS_NAMES = ['東西', '南北'] as const;
export const CAR_KEYS = ['east', 'south', 'west', 'north'] as const;
export const TIME_KEYS = ['green0', 'green1', 'arrow0', 'arrow1', 'yellow', 'allRed', 'walk'] as const;
export type TimeKey = (typeof TIME_KEYS)[number];
export type FlowKey = (typeof CAR_KEYS)[number] | 'left' | 'right' | 'walkers' | 'bus' | 'bike';
export type PKey = TimeKey | FlowKey;
type Def = ParamDef & { k: PKey };

const { timing, layout } = PRESETS[0],
  demand = demandOf('normal', layout);

const def = (
  k: PKey,
  name: string,
  sub: string,
  unit: Unit,
  v: number,
  [min, max, step]: readonly [number, number, number],
  pre: readonly number[],
): Def => ({
  ...linDef({
    k,
    nm: name,
    sym: '',
    name,
    sub,
    unit,
    min,
    max,
    v,
    ph: `例 ${v || pre[1]}`,
    step,
    big: step * 5,
    sign: 'nonneg',
    notation: 'plain',
    pre: pre.map((x) => [x, String(x)]),
    inputmode: 'decimal',
  }),
  k,
});

export const GREEN_MAX = 90;
export const ARROW_MAX = 60;
const arrow = (k: 'arrow0' | 'arrow1', name: string, v: number): Def => ({
  ...def(k, name, '赤信号と一緒に、右折だけを進める矢印を出す時間です。', '秒', v, [0, ARROW_MAX, 1], [0, 8, 15, 30]),
  pre: [
    [0, 'なし'],
    [8, '8'],
    [15, '15'],
    [30, '30'],
  ],
  format: { view: (x) => (x ? String(x) : 'なし'), text: (x) => (x ? `${x} 秒` : 'なし') },
});

export const TIME_DEFS: readonly Def[] = [
  def('green0', '東西の青', '東西の車が進める時間です。', '秒', timing.green[0], [8, GREEN_MAX, 1], [20, 30, 40, 60]),
  def('green1', '南北の青', '南北の車が進める時間です。', '秒', timing.green[1], [8, GREEN_MAX, 1], [20, 30, 40, 60]),
  arrow('arrow0', '東西の右折矢印', timing.arrow[0]),
  arrow('arrow1', '南北の右折矢印', timing.arrow[1]),
  def('yellow', '黄', '青や右折矢印の後に黄を出す時間です。', '秒', timing.yellow, [2, 6, 1], [3, 4]),
  def(
    'allRed',
    '全方向が赤',
    '交差点に残った車が出ていくのを待つ時間です。',
    '秒',
    timing.allRed,
    [0, 8, 1],
    [1, 2, 3, 5],
  ),
];
export const WALK_DEF: Def = def(
  'walk',
  '歩行者の青',
  'スクランブルで、車をすべて止めて歩行者を渡す時間です。点滅を含みます。ふつうの横断歩道では、車の青に合わせて自動で決まります。',
  '秒',
  timing.walk,
  [20, 90, 1],
  [40, 50, 60],
);

const share = (k: FlowKey, name: string, sub: string, v: number, max: number, pre: number[], step = 5): Def =>
  def(k, name, sub, '%', v, [0, max, step], pre);

export const FLOW_DEFS: readonly Def[] = [
  ...CAR_KEYS.map((k, i) =>
    def(
      k,
      `${ARM_NAMES[i]}から`,
      `${ARM_NAMES[i]}の道から入ってくる車の台数です。`,
      '台/時',
      demand.cars[i],
      [0, 2000, 10],
      [0, 270, 540, 810, 1440],
    ),
  ),
  share('left', '左折', '左折する車の割合です。左折と右折の残りは直進します。', 20, 50, [0, 20, 40]),
  share('right', '右折', '右折する車の割合です。', demand.right, 50, [0, 20, 40]),
  def('walkers', '歩行者', '横断歩道 1 本を渡る人数です。', '人/時', demand.walkers, [0, 1200, 20], [0, 100, 300, 600]),
  share('bus', 'バス', '長さ 10.5 m のバスの割合です。', 4, 20, [0, 4, 10, 20], 1),
  share('bike', 'バイク', 'バイクの割合です。', 8, 30, [0, 8, 15, 30], 1),
];

export const flowOf = (v: Readonly<Record<PKey, number>>): Flow => ({
  cars: CAR_KEYS.map((k) => v[k]),
  left: v.left / 100,
  right: v.right / 100,
  bus: v.bus / 100,
  bike: v.bike / 100,
  walkers: v.walkers,
});
export const timingOf = (v: Readonly<Record<PKey, number>>): Timing => ({
  green: [v.green0, v.green1],
  arrow: [v.arrow0, v.arrow1],
  yellow: v.yellow,
  allRed: v.allRed,
  walk: v.walk,
});
