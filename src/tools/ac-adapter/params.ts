/** ACアダプタのページの入力の定義 */
import { linDef, type ParamDef } from '@lib/ui/param-def';

export type PKey = 'vac' | 'load';
export const PARAMS: readonly (ParamDef & { k: PKey })[] = [
  {
    ...linDef({
      k: 'vac',
      nm: 'コンセントの電圧',
      sym: '',
      name: 'コンセントの電圧',
      sub: '交流の電圧の大きさを表す実効値で、最大値はこの約 1.4 倍。日本は 100 V、ヨーロッパは 230 V',
      unit: 'V',
      min: 90,
      max: 240,
      v: 100,
      ph: '例 100',
      step: 5,
      big: 20,
      pre: [
        [100, '100'],
        [120, '120'],
        [230, '230'],
      ],
    }),
    k: 'vac',
  },
  {
    ...linDef({
      k: 'load',
      nm: '機器が使う電流',
      sym: '',
      name: '機器が使う電流',
      sub: 'USB につないだ機器に流れる電流。多いほど平滑コンデンサの電気が早く減る',
      unit: 'A',
      min: 0.1,
      max: 2.4,
      v: 2,
      ph: '例 1',
      step: 0.1,
      big: 0.5,
      pre: [
        [0.1, '0.1'],
        [0.5, '0.5'],
        [1, '1'],
        [2, '2'],
      ],
    }),
    k: 'load',
  },
];
