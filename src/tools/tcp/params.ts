import type { ParamDef } from '@lib/ui/param-def';
import type { PickItem } from '@lib/ui/pick-menu';
import type { Algo } from './cc';

export type PKey = 'mbps' | 'cap';
export type Who = Algo | 'off';
export const WHO: readonly PickItem<Who>[] = [
  { v: 'reno', name: 'Reno', note: '送れる数を少しずつ増やし、パケットを失うと半分に減らす' },
  { v: 'cubic', name: 'CUBIC', note: 'パケットを失うと 7 割に減らし、減らす前の数の近くまで速く戻す' },
  { v: 'bbr', name: 'BBR', note: 'データが届く速度と往復時間を測り、それに合わせて送る' },
  { v: 'off', name: '休み', note: '送るのを止める' },
];
export const nameOf = (w: Who): string => WHO.find((x) => x.v === w)?.name ?? '';
/** 開いたときの送り手 */
export const FIRST: readonly Who[] = ['reno', 'reno', 'reno', 'off'];
/** パケットを目で数えられるように、初めは回線を遅く、待ち行列を短くしておく */
export const PARAMS: (ParamDef & { k: PKey })[] = [
  {
    k: 'mbps',
    nm: '回線速度',
    sym: '',
    name: '回線速度',
    sub: '全員で分け合う回線が 1 秒に送れる量です。',
    unit: 'Mbps',
    min: 1,
    max: 10,
    v: 1,
    ph: '例 1',
    lin: { step: 1, big: 2 },
    notation: 'plain',
    pre: [
      [1, '1'],
      [2, '2'],
      [5, '5'],
      [10, '10'],
    ],
    inputmode: 'decimal',
  },
  {
    k: 'cap',
    nm: '待ち行列の長さ',
    sym: '',
    name: '待ち行列',
    sub: 'ルータの待ち行列に並べるパケットの最大数です。',
    unit: '個',
    min: 5,
    max: 100,
    v: 10,
    ph: '例 10',
    list: Array.from({ length: 20 }, (_, i) => (i + 1) * 5),
    jump: 5,
    snap: true,
    notation: 'plain',
    pre: [
      [5, '5'],
      [10, '10'],
      [20, '20'],
      [50, '50'],
      [100, '100'],
    ],
    inputmode: 'decimal',
  },
];
