/** 条件の行・電線の長さの目盛り・例 */
import { type ParamDef, unitFormat } from '@lib/ui/param-def';

const comma = (v: number): string => v.toLocaleString('ja-JP');

export type Key = 'p' | 'ohm' | 'vg';
export const PARAMS: readonly (ParamDef & { k: Key })[] = [
  {
    k: 'p',
    nm: '家で使う電力',
    sym: '',
    name: '家で使う電力',
    sub: '電気製品が使う電力の合計',
    unit: 'W',
    min: 100,
    max: 10_000,
    v: 2000,
    ph: '2000',
    pre: [
      [100, '照明'],
      [1000, '炊飯器'],
      [2000, '炊飯器とエアコン'],
      [5000, '同時にたくさん'],
    ],
    list: [100, 200, 300, 500, 700, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10_000],
    log: true,
    notation: 'plain',
    format: unitFormat(comma, 'W'),
  },
  {
    k: 'ohm',
    nm: '電線 1 km の抵抗',
    sym: '',
    name: '電線 1 km の抵抗',
    sub: '往復 2 本のうちの 1 本分。細い電線ほど大きい',
    unit: 'Ω',
    min: 0.05,
    max: 5,
    v: 0.5,
    ph: '0.5',
    pre: [
      [0.1, '太い'],
      [0.5, '標準'],
      [2, '細い'],
    ],
    list: [0.05, 0.07, 0.1, 0.15, 0.2, 0.3, 0.5, 0.7, 1, 1.5, 2, 3, 5],
    log: true,
    notation: 'plain',
  },
  {
    k: 'vg',
    nm: '発電機の電圧',
    sym: '',
    name: '発電機の電圧',
    sub: '変圧器や変換器を外すと、この電圧のまま送る',
    unit: 'V',
    min: 100,
    max: 690,
    v: 100,
    ph: '100',
    pre: [
      [100, '100 V'],
      [200, '200 V'],
      [400, '400 V'],
      [690, '690 V'],
    ],
    list: [100, 120, 150, 200, 250, 300, 400, 500, 600, 690],
    log: true,
    notation: 'plain',
  },
];

/** 電線の長さのつまみで選べる値 [km]。10 倍ごとに同じ数だけ並べ、目盛りの間隔をそろえる */
export const KM: readonly number[] = [
  ...[0.1, 1, 10, 100].flatMap((d) => [1, 1.5, 2, 3, 5, 7].map((k) => Number((d * k).toFixed(2)))),
  1000,
];
export const KM_TICKS: readonly string[] = ['100 m', '1 km', '10', '100', '1,000'];

/** 送る電圧のつまみの範囲と目盛り [V]。装置を外したときは、発電機の電圧を動かす */
export const SEND: readonly number[] = [100, 400, 1600, 6600];
export const OWN: readonly number[] = [100, 200, 400, 690];
/** つまみの電圧を、読みやすい数にそろえる */
export const roundVolt = (v: number): number => {
  const step = v >= 1000 ? 100 : v >= 200 ? 10 : 5;
  return Math.round(v / step) * step;
};

export type ExampleId = 'std' | 'near' | 'far' | 'max' | 'many' | 'thin';
export interface Example {
  v: ExampleId;
  name: string;
  note: string;
  p: number;
  km: number;
  ohm: number;
}
export const EXAMPLES: readonly Example[] = [
  { v: 'std', name: '1 km 先の家', note: '2,000 W を使う', p: 2000, km: 1, ohm: 0.5 },
  { v: 'near', name: '100 m 先の家', note: '低い電圧でも損失は少ない', p: 2000, km: 0.1, ohm: 0.5 },
  { v: 'far', name: '100 km 先の家', note: '交流と直流に差が出る', p: 2000, km: 100, ohm: 0.5 },
  { v: 'max', name: '1,000 km 先の家', note: '東京から鹿児島くらい', p: 2000, km: 1000, ohm: 0.5 },
  { v: 'many', name: '電気をたくさん使う家', note: '1 km 先で 5,000 W', p: 5000, km: 1, ohm: 0.5 },
  { v: 'thin', name: '細い電線', note: '1 km 先で抵抗が 4 倍', p: 2000, km: 1, ohm: 2 },
];

/** 送り方の組 [列の名前, 画面の名前, 電圧を変える装置] */
export const LANES = [
  ['ac', '交流', '変圧器'],
  ['dc', '直流', '変換器'],
] as const;
export type Mode = 'ac' | 'dc' | 'both';
