/** 入力の行 */
import { minus } from '@lib/num/format';
import { type ParamDef, unitFormat } from '@lib/ui/param-def';

export const EV: ParamDef = {
  k: 'ev',
  nm: '明るさ',
  sym: '',
  name: '明るさ',
  sub: '晴れた屋外は 14 EV 前後、明るい室内は 6 EV 前後、街灯だけの夜道は 0 EV 前後。暗いほど像にノイズが増える',
  unit: 'EV',
  min: -4,
  max: 14,
  v: 12,
  ph: '例 6',
  sign: 'any',
  pre: [
    [-4, '−4'],
    [0, '0'],
    [6, '6'],
    [12, '12'],
  ],
  lin: { step: 1, big: 4 },
  notation: 'plain',
  format: unitFormat((v) => minus(String(v)), 'EV'),
};
export const FNUM: ParamDef = {
  k: 'N',
  nm: 'F',
  sym: '<i>F</i>',
  name: '絞り',
  sub: '絞ると光の通る範囲が狭くなり、2 つの像のずれも小さくなる',
  unit: '',
  min: 1.4,
  max: 11,
  v: 1.4,
  ph: '例 2.8',
  pre: [
    [1.4, 'F1.4'],
    [2.8, 'F2.8'],
    [5.6, 'F5.6'],
    [11, 'F11'],
  ],
  list: [1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11],
  log: true,
  notation: 'plain',
  snap: true,
  format: { input: (v) => String(v), step: (v) => `F${v}`, text: (v) => `F${v}` },
};
/** これより暗いと夜の写真にする [EV] */
export const NIGHT = 5;
