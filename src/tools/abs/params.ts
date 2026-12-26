/** ABS のページの入力の定義と、選んで見られる例 */
import { linDef, type ParamDef } from '@lib/ui/param-def';
import type { RoadId } from './road';

export const V0: ParamDef & { k: 'v0' } = {
  ...linDef({
    k: 'v0',
    nm: '速さ',
    sym: '',
    name: 'ブレーキ前の速さ',
    sub: 'ブレーキを踏む直前の速さです。',
    unit: 'km/h',
    min: 30,
    max: 100,
    v: 60,
    ph: '例 60',
    step: 5,
    big: 10,
    pre: [
      [40, '40'],
      [60, '60'],
      [80, '80'],
    ],
  }),
  k: 'v0',
};

/** まっすぐ止まる・よけながら止まる */
export type Way = 'go' | 'dodge';
export const WAYS = [
  ['go', 'まっすぐ止まる'],
  ['dodge', 'よけながら止まる'],
] as const;

export interface Example {
  name: string;
  road: RoadId;
  way: Way;
  /** 速さ [km/h] */
  v: number;
}
export const EXAMPLES: readonly Example[] = [
  { name: '雨の道で障害物をよける', road: 'wet', way: 'dodge', v: 60 },
  { name: '乾いた道で強くブレーキを掛ける', road: 'dry', way: 'go', v: 80 },
  { name: '雪道で障害物をよける', road: 'snow', way: 'dodge', v: 40 },
  { name: '砂利道でまっすぐ止まる', road: 'gravel', way: 'go', v: 50 },
  { name: '凍った道でまっすぐ止まる', road: 'ice', way: 'go', v: 30 },
];
/** 例にない条件を選んでいるときの値 */
export const OWN = '-1';
