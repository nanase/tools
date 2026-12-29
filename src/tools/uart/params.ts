/** UART のページの入力の定義 */
import { type Opt, plain } from '@lib/bus/params';
import { fixedMinus, type ParamDef } from '@lib/ui/param-def';

export type PKey = 'baud' | 'err' | 'rate';

const signed = (v: number) => `${v > 0 ? '+' : ''}${fixedMinus(v, 2)}`;
export const PARAMS: (ParamDef & { k: PKey })[] = [
  {
    k: 'baud',
    nm: '通信速度',
    sym: '',
    name: '通信速度',
    sub: '送信側が 1 秒に送るビットの数',
    unit: 'bps',
    min: 300,
    max: 921600,
    v: 9600,
    ph: '例 9600',
    list: [300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600],
    log: true,
    snap: true,
    notation: 'plain',
    format: { ...plain, text: (x) => `${x} bps` },
    pre: [
      [300, '300'],
      [9600, '9600'],
      [115200, '115200'],
    ],
  },
  {
    k: 'err',
    nm: '受信側のずれ',
    sym: '',
    name: '受信側のずれ',
    sub: '受信側の時計が送信側より速い割合。− は遅い',
    unit: '%',
    min: -12,
    max: 12,
    v: 0,
    ph: '例 3',
    lin: { step: 0.5, big: 2 },
    sign: 'any',
    notation: 'plain',
    format: { input: (x) => fixedMinus(x, 2), view: signed, step: signed, text: (x) => `${signed(x)} %` },
    pre: [
      [-6, '−6'],
      [-3, '−3'],
      [0, '0'],
      [3, '+3'],
      [6, '+6'],
    ],
  },
  {
    k: 'rate',
    nm: '再生速度',
    sym: '',
    name: '再生速度',
    sub: '1 秒に進むビットの数',
    unit: 'ビット/秒',
    min: 1,
    max: 64,
    v: 4,
    ph: '例 4',
    list: [1, 2, 4, 8, 16, 32, 64],
    log: true,
    snap: true,
    notation: 'plain',
    format: { ...plain, text: (x) => `${x} ビット/秒` },
    pre: [
      [1, '1'],
      [4, '4'],
      [16, '16'],
    ],
  },
];

export const DATA_OPT: Opt = [
  ['8', '8 ビット'],
  ['7', '7 ビット'],
];
export const PARITY_OPT: Opt = [
  ['n', 'なし'],
  ['e', '偶数'],
  ['o', '奇数'],
];
export const STOP_OPT: Opt = [
  ['1', '1 ビット'],
  ['2', '2 ビット'],
];
/** 送る文字の初めの値と、入力できる長さ */
export const TEXT = 'Hello';
export const TEXT_MAX = 16;
