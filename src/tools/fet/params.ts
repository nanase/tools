/** 入力欄の定義と、メニューの項目 */
import { linDef, type ParamDef } from '@lib/ui/param-def';
import { DEMOS, S } from './demos';
import { REALS } from './opened';

const pre = (...vs: number[]): [number, string][] => vs.map((v) => [v, String(v)]),
  /** 30 mV を「30 m」と書き、単位の V と並べる */
  milli = (v: number): string => (v ? `${Number((v * 1000).toPrecision(3))} m` : '0');

/** ゲート側の電源電圧の補足。p チャネルでは文を足す */
export const VG_SUB = '2.2 kΩ の抵抗を通してゲートにつないだ電源の電圧',
  VG_SUB_P = `${VG_SUB}。p チャネルでは負の電圧になるため、大きさで入力します`;

export const P = {
  vg: linDef({
    k: 'vg',
    nm: 'ゲート側の電源電圧',
    sym: '',
    name: 'ゲート側の電源電圧',
    sub: VG_SUB,
    unit: 'V',
    sign: 'nonneg',
    min: 0,
    max: 5,
    v: S.vg,
    ph: '例 2.5',
    step: 0.05,
    big: 0.5,
    pre: pre(0, 2, 2.5, 3, 5),
  }),
  vi: linDef({
    k: 'vi',
    nm: '入力電圧',
    sym: '',
    name: '入力電圧',
    sub: '',
    unit: 'V',
    sign: 'nonneg',
    min: 0,
    max: 6,
    v: S.vi,
    ph: '例 3',
    step: 0.05,
    big: 0.5,
    pre: pre(0, 2, 2.3, 3, 6),
  }),
  duty: linDef({
    k: 'duty',
    nm: 'デューティ比',
    sym: '',
    name: 'デューティ比',
    sub: '1 周期のうち、ゲート電圧が高い時間の割合',
    unit: '%',
    sign: 'nonneg',
    min: 0,
    max: 100,
    v: S.duty * 100,
    ph: '例 50',
    step: 1,
    big: 10,
    pre: pre(0, 25, 50, 75, 100),
  }),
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
} satisfies Record<string, ParamDef>;

export const KIND_ITEMS = [
  { v: 'n', name: 'n チャネル', note: '電子が電流を運ぶ' },
  { v: 'p', name: 'p チャネル', note: '正孔が電流を運ぶ' },
] as const;
export const DEMO_ITEMS = DEMOS.map(({ id, name, tag, note }) => ({ v: id, name, tag, note }));
export const REAL_ITEMS = REALS.map(({ id, name, note }) => ({ v: id, name, note }));
