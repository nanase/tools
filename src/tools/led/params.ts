/** LED のページの入力の定義 */
import { linDef, type ParamDef } from '@lib/ui/param-def';

export type PKey = 'e' | 'r';
export const PARAMS: readonly (ParamDef & { k: PKey })[] = [
  {
    ...linDef({
      k: 'e',
      nm: '電池の電圧',
      sym: '<i>E</i>',
      name: '電池の電圧',
      sub: '乾電池 1 本は 1.5 V',
      unit: 'V',
      min: 0,
      max: 12,
      v: 5,
      ph: '例 3',
      step: 0.1,
      big: 1,
      sign: 'nonneg',
      pre: [
        [1.5, '1.5'],
        [3, '3'],
        [5, '5'],
        [9, '9'],
        [12, '12'],
      ],
    }),
    k: 'e',
  },
  {
    k: 'r',
    nm: '抵抗値',
    sym: '<i>R</i>',
    name: '抵抗値',
    sub: '大きいほど電流は小さくなる',
    unit: 'Ω',
    min: 10,
    max: 10000,
    v: 150,
    ph: '例 100',
    series: 12,
    pre: [
      [47, '47'],
      [100, '100'],
      [330, '330'],
      [1000, '1k'],
      [4700, '4.7k'],
    ],
  },
];
