import type { ParamDef } from '@lib/ui/param-def';
import type { PickItem } from '@lib/ui/pick-menu';
import type { Algo } from './cc';

export type PKey = 'mbps' | 'cap';
export type Who = Algo | 'off';
export const WHO: readonly PickItem<Who>[] = [
  { v: 'reno', name: 'Reno', note: '少しずつ速度を上げ、消えたら半分に下げる' },
  { v: 'cubic', name: 'CUBIC', note: '消えたら 7 割に下げ、前の速度の近くまで早く戻す' },
  { v: 'bbr', name: 'BBR', note: '届く速さと往復の時間を測り、それに合わせて送る' },
  { v: 'off', name: '休み', note: '送るのを止める' },
];
export const nameOf = (w: Who): string => WHO.find((x) => x.v === w)?.name ?? '';
/** 開いたときの送り手 */
export const FIRST: readonly Who[] = ['reno', 'reno', 'reno', 'off'];
/** パケットを目で数えられるように、初めは回線を遅く、待ち行列を短くしておく */
export const PARAMS: (ParamDef & { k: PKey })[] = [
  {
    k: 'mbps',
    nm: '回線の速さ',
    sym: '',
    name: '回線の速さ',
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
    sub: 'ルータに並べられるパケットの数です。',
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
