import type { ParamDef } from '@lib/ui/param-def';

export const DIGITS: ParamDef = {
  k: 'digits',
  nm: '有効桁数',
  sym: '',
  name: '有効桁数',
  sub: '答えを表示する桁数。内部では 50 桁以上で計算します。',
  unit: '',
  min: 3,
  max: 30,
  v: 12,
  ph: '例 12',
  lin: { step: 1, big: 5 },
  notation: 'plain',
  pre: [
    [6, '6'],
    [12, '12'],
    [20, '20'],
    [30, '30'],
  ],
};
