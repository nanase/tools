/** 入力欄の定義と、メニューの項目 */
import { linDef, type ParamDef } from '@lib/ui/param-def';
import { DEMOS, S } from './demos';

const pre = (...vs: number[]): [number, string][] => vs.map((v) => [v, String(v)]),
  /** 30 mV を「30 m」と書き、単位の V と並べる */
  milli = (v: number): string => (v ? `${Number((v * 1000).toPrecision(3))} m` : '0');

/** ベース側の電源電圧の補足。pnp 型では文を足す */
export const VB_SUB = '2.2 kΩ の抵抗を通してベースにつないだ電源の電圧',
  VB_SUB_PNP = `${VB_SUB}。pnp 型では負の電圧になるため、大きさで入力します`;

export const P = {
  vb: linDef({
    k: 'vb',
    nm: 'ベース側の電源電圧',
    sym: '',
    name: 'ベース側の電源電圧',
    sub: VB_SUB,
    unit: 'V',
    sign: 'nonneg',
    min: 0,
    max: 5,
    v: S.vb,
    ph: '例 1.4',
    step: 0.05,
    big: 0.5,
    pre: pre(0, 0.7, 1.4, 2, 5),
  }),
  lux: {
    ...linDef({
      k: 'lux',
      nm: '周囲の明るさ',
      sym: '',
      name: '周囲の明るさ',
      sub: '',
      unit: 'lx',
      sign: 'nonneg',
      min: 0,
      max: 1000,
      v: S.lux,
      ph: '例 10',
      step: 1,
      big: 10,
      pre: pre(0, 5, 20, 50, 300),
    }),
    lin: undefined,
    list: [0, 1, 2, 3, 5, 7, 10, 15, 20, 25, 30, 40, 50, 70, 100, 200, 300, 500, 1000],
  },
  cap: {
    k: 'cap',
    nm: 'コンデンサ',
    sym: '',
    name: 'コンデンサの容量',
    sub: '',
    unit: 'F',
    min: 4.7e-6,
    max: 100e-6,
    v: S.cap,
    ph: '例 22u',
    list: [4.7e-6, 10e-6, 22e-6, 33e-6, 47e-6, 68e-6, 100e-6],
    log: true,
    pre: [
      [4.7e-6, '4.7µ'],
      [10e-6, '10µ'],
      [22e-6, '22µ'],
      [47e-6, '47µ'],
      [100e-6, '100µ'],
    ],
  },
  amp: {
    ...linDef({
      k: 'amp',
      nm: '入力信号の振幅',
      sym: '',
      name: '入力信号の振幅',
      sub: '',
      unit: 'V',
      sign: 'nonneg',
      min: 0,
      max: 0.1,
      v: S.amp,
      ph: '例 30m',
      step: 0.005,
      big: 0.01,
      pre: [
        [0, '0'],
        [0.01, '10m'],
        [0.03, '30m'],
        [0.06, '60m'],
        [0.1, '100m'],
      ],
    }),
    format: { input: milli, step: milli, view: milli, text: (v) => (v ? `${milli(v)}V` : '0 V') },
  },
  rb: {
    k: 'rb',
    nm: 'バイアス抵抗',
    sym: '',
    name: 'バイアス抵抗',
    sub: '入力信号がないときのベース電流を決める抵抗',
    unit: 'Ω',
    min: 100e3,
    max: 2.2e6,
    v: S.rb,
    ph: '例 330k',
    list: [100e3, 150e3, 220e3, 330e3, 470e3, 680e3, 1e6, 1.5e6, 2.2e6],
    log: true,
    pre: [
      [100e3, '100k'],
      [220e3, '220k'],
      [330e3, '330k'],
      [1e6, '1M'],
      [2.2e6, '2.2M'],
    ],
  },
} satisfies Record<string, ParamDef>;

export const KIND_ITEMS = [
  { v: 'npn', name: 'npn 型', note: '主に電子が電流を運ぶ' },
  { v: 'pnp', name: 'pnp 型', note: '主に正孔が電流を運ぶ' },
] as const;
export const DEMO_ITEMS = DEMOS.map(({ id, name, tag, note }) => ({ v: id, name, tag, note }));
