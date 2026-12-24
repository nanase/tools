/** 蛍光灯のページの入力の定義 */
import { linDef, type ParamDef } from '@lib/ui/param-def';

export const TEMP: ParamDef & { k: 'temp' } = {
  ...linDef({
    k: 'temp',
    nm: '管の温度',
    sym: '',
    name: '管の温度',
    sub: '管のいちばん冷たい所の温度。水銀の蒸気の量が決まる',
    unit: '°C',
    min: 0,
    max: 80,
    v: 40,
    ph: '例 40',
    step: 1,
    big: 10,
    sign: 'nonneg',
    pre: [
      [10, '10'],
      [25, '25'],
      [40, '40'],
      [60, '60'],
    ],
  }),
  k: 'temp',
};
