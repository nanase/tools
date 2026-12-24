import type { Unit } from '@lib/num/parse';
import { linDef, type ParamDef } from '@lib/ui/param-def';
export type PKey = 'headway' | 'wide' | 'dwell' | 'slack' | 'sec';
const def = (
  k: PKey,
  name: string,
  sub: string,
  unit: Unit,
  v: number,
  [min, max, step]: readonly [number, number, number],
  pre: readonly number[],
): ParamDef & { k: PKey } => ({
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
    ph: `例 ${v}`,
    step,
    big: step * 4,
    sign: 'nonneg',
    notation: 'plain',
    pre: pre.map((x) => [x, String(x)]),
    inputmode: 'decimal',
  }),
  k,
});
export const HEADWAY = (v: number) =>
  def('headway', '発車間隔', '同じ向きの列車が発車する間隔です。', '秒', v, [90, 300, 5], [120, 150, 180, 240]);
export const WIDE = (v: number) =>
  def('wide', '発車間隔', '同じ向きの列車が発車する間隔です。', '秒', v, [250, 600, 10], [260, 300, 360, 480]);
export const DWELL = def('dwell', '最短の停車時間', '乗り降りに必要な時間です。', '秒', 40, [20, 90, 5], [20, 40, 60]);
export const SLACK = def(
  'slack',
  '停車時間の余裕',
  '遅れに備えて各駅の停車時間に加えておく時間です。遅れた列車はこの範囲で停車を短くして遅れを取り戻します。',
  '秒',
  5,
  [0, 30, 1],
  [0, 5, 10, 20],
);
export const SEC = (v: number) =>
  def('sec', '発車の遅延', '選んだ列車が次の駅で発車を遅らせる時間です。', '秒', v, [10, 300, 10], [30, 60, 120, 180]);
