/** SPI のページの入力の定義 */

import { byteParam, type Opt, plain } from '@lib/bus/params';
import type { ParamDef } from '@lib/ui/param-def';
import { DEVS } from './bus';
import type { IconId } from './icons';

export type PKey = 'd0' | 'd1' | 'd2' | 'f' | 'len' | 'rate';

export const PARAMS: (ParamDef & { k: PKey })[] = [
  byteParam('d0', 'データ 1', 0x2a),
  byteParam('d1', 'データ 2', 0x07),
  byteParam('d2', 'データ 3', 0x5a),
  {
    k: 'f',
    nm: 'f',
    sym: '<i>f</i>',
    name: 'クロック',
    sub: 'SCK の周波数',
    unit: 'Hz',
    min: 100e3,
    max: 50e6,
    v: 1e6,
    ph: '例 10M',
    list: [100e3, 200e3, 500e3, 1e6, 2e6, 5e6, 10e6, 20e6, 30e6, 50e6],
    log: true,
    snap: true,
    pre: [
      [1e6, '1M'],
      [10e6, '10M'],
      [20e6, '20M'],
    ],
  },
  {
    k: 'len',
    nm: 'L',
    sym: '<i>L</i>',
    name: '配線の長さ',
    sub: 'マスタと機器の間',
    unit: 'm',
    min: 0.05,
    max: 3,
    v: 0.1,
    ph: '例 0.5',
    list: [0.05, 0.1, 0.2, 0.3, 0.5, 1, 1.5, 2, 3],
    log: true,
    snap: true,
    notation: 'plain',
    format: { ...plain, text: (x) => `${x} m` },
    pre: [
      [0.1, '0.1'],
      [1, '1'],
      [2, '2'],
    ],
  },
  {
    k: 'rate',
    nm: '再生速度',
    sym: '',
    name: '再生速度',
    sub: '1 秒に進むクロックの数',
    unit: 'クロック/秒',
    min: 0.25,
    max: 16,
    v: 1,
    ph: '例 1',
    list: [0.25, 0.5, 1, 2, 4, 8, 16],
    log: true,
    snap: true,
    notation: 'plain',
    format: { ...plain, text: (x) => `${x} クロック/秒` },
    pre: [
      [0.5, '0.5'],
      [1, '1'],
      [4, '4'],
    ],
  },
];

export const CONN_OPT: Opt = [
  ['cs', '個別の CS'],
  ['chain', 'デイジーチェーン'],
];
export const MODE_OPT: Opt = [0, 1, 2, 3].map((m) => [String(m), String(m), `CPOL ${m >> 1}・CPHA ${m & 1}`]);
export const ORDER_OPT: Opt = [
  ['msb', 'MSB から'],
  ['lsb', 'LSB から'],
];
/** 宛先の選択肢: [番号, 図柄, 名前] */
export const DEST_OPT: readonly (readonly [number, IconId, string])[] = DEVS.map((d, k) => [k, d.k, d.name] as const);
