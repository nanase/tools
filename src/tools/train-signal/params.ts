/** 条件の行。発車間隔の行は、短い間隔の例と長い間隔の例で範囲が違うので 2 本ある */
import { linDef, type ParamDef } from '@lib/ui/param-def';

export type PKey = 'headway' | 'wide' | 'dwell' | 'slack' | 'sec';

const def = (
  k: PKey,
  name: string,
  sub: string,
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
    unit: '秒',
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

export const SAME_WAY = '同じ向きの列車が発車する間隔です。';
/** 追い越しの例で出す説明 */
export const SAME_KIND = '急行どうし・各駅停車どうしが発車する間隔です。';
export const HEADWAY = def('headway', '発車間隔', SAME_WAY, 135, [90, 300, 5], [120, 150, 180, 240]);
export const WIDE = def('wide', '発車間隔', SAME_WAY, 260, [250, 600, 10], [260, 300, 360, 480]);
export const DWELL = def('dwell', '最短の停車時間', '乗り降りに必要な時間です。', 40, [20, 90, 5], [20, 40, 60]);
export const SLACK = def(
  'slack',
  '停車時間の余裕',
  '遅れに備えて各駅の停車時間に加えておく時間です。遅れた列車はこの範囲で停車を短くして遅れを取り戻します。',
  5,
  [0, 30, 1],
  [0, 5, 10, 20],
);
export const SEC = def(
  'sec',
  '発車の遅延',
  '選んだ列車が次の駅で発車を遅らせる時間です。',
  120,
  [10, 300, 10],
  [30, 60, 120, 180],
);
export const DEFS = [HEADWAY, WIDE, DWELL, SLACK, SEC] as const;

/** 駅の間を分ける数と、1 区間のおよその長さ */
export const BLOCKS = [
  [1, '1 km'],
  [2, '550 m'],
  [3, '300 m'],
  [4, '200 m'],
] as const;
