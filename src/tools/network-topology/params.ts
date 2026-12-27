/** ネットワークトポロジーのページの入力の定義 */
import type { ChoiceList } from '@lib/ui/choice';
import type { ParamDef } from '@lib/ui/param-def';
import { ALL, DEF } from './sim';

export type PKey = 'ttl' | 'rate' | 'pn' | 'pe';

/** 知っている範囲の選択肢 */
export const RANGE_OPT = [
  [0, 'なし'],
  [1, '1'],
  [2, '2'],
  [3, '3'],
  [ALL, '全体'],
] as const satisfies ChoiceList;
export const rangeName = (k: number): string => RANGE_OPT.find(([v]) => v === k)?.[1] ?? String(k);

const fault = (k: PKey, name: string, v: number): ParamDef & { k: PKey } => ({
  k,
  nm: name,
  sym: '',
  name,
  sub: '故障している時間の割合',
  unit: '%',
  min: 0,
  max: 30,
  v,
  ph: '例 5',
  lin: { step: 1, big: 5 },
  sign: 'nonneg',
  notation: 'plain',
  pre: [
    [0, '0%'],
    [5, '5%'],
    [10, '10%'],
    [20, '20%'],
  ],
  inputmode: 'decimal',
});

export const PARAMS: (ParamDef & { k: PKey })[] = [
  {
    k: 'ttl',
    nm: 'TTL の初期値',
    sym: '',
    name: 'TTL の初期値',
    sub: '中継できる回数',
    unit: '回',
    min: 1,
    max: 40,
    v: DEF.ttl,
    ph: '例 12',
    /* 回数なので整数だけにする */
    list: Array.from({ length: 40 }, (_, i) => i + 1),
    jump: 5,
    snap: true,
    notation: 'plain',
    pre: [
      [3, '3'],
      [6, '6'],
      [12, '12'],
      [30, '30'],
    ],
    inputmode: 'decimal',
  },
  {
    k: 'rate',
    nm: 'パケットの発生率',
    sym: '',
    name: '発生率',
    sub: '1 つのノードが 1 ホップ分の時間に送り出すパケットの平均個数です。図の混み具合だけが変わります。',
    unit: '個',
    min: 0.02,
    max: 0.4,
    v: DEF.rate,
    ph: '例 0.2',
    lin: { step: 0.02, big: 0.1 },
    notation: 'plain',
    pre: [
      [0.02, '0.02'],
      [0.1, '0.1'],
      [0.2, '0.2'],
      [0.4, '0.4'],
    ],
    inputmode: 'decimal',
  },
  fault('pn', 'ノードの故障率', DEF.pn * 100),
  fault('pe', 'エッジの故障率', DEF.pe * 100),
];
