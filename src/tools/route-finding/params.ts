import { linDef } from '@lib/ui/param-def';

export const WEIGHT = linDef({
  k: 'w',
  nm: '重み',
  sym: '<i>w</i>',
  name: 'A* 探索の見積もりの重み',
  sub: '見積もりに掛ける倍率です。1 までなら必ず最短になります。',
  unit: '',
  min: 0,
  max: 5,
  v: 1,
  ph: '1',
  step: 0.1,
  big: 0.5,
  pre: [
    [0, '0 ダイクストラ法'],
    [1, '1 A* 探索'],
    [2, '2'],
    [5, '5'],
  ],
});

export const METRICS = [
  ['dist', '距離'],
  ['time', '所要時間'],
] as const;
