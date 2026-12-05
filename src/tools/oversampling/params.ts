/** オーバーサンプリングのページの入力の定義 */
import { linList } from '../../lib/eseries';
import type { ParamDef } from '../../lib/param-def';
import type { WaveId } from './dsp';

const sig = (v: number, s: number) => String(Number(v.toPrecision(s)));
const dB = (v: number) => (v > 0 ? `+${sig(v, 3)}` : sig(v, 3).replace('-', '−'));

export type PKey = 'f' | 'swd' | 'vol';

export const F_MIN = 50,
  F_MAX = 20000;
/** 有効数字 3 桁に丸める */
const nice3 = (v: number): number => {
  const p = 10 ** (Math.floor(Math.log10(v)) - 2);
  return Math.round(Math.round(v / p) * p);
};
/** 約 1 % 刻みの対数の並びに、有効数字 2 桁のきりのよい値と 440・1760 を足す */
function fList(): number[] {
  const a: number[] = [440, 1760];
  for (let i = 0; i <= 600; i++) a.push(nice3(F_MIN * (F_MAX / F_MIN) ** (i / 600)));
  for (let p = 10; p <= F_MAX; p *= 10) for (let m = 10; m < 100; m++) a.push((m * p) / 10);
  return [...new Set(a)].filter((v) => v >= F_MIN && v <= F_MAX).sort((x, y) => x - y);
}

export const PARAMS: (ParamDef & { k: PKey })[] = [
  {
    k: 'f',
    nm: 'f',
    sym: '<i>f</i>',
    name: '周波数',
    sub: '基本周波数',
    unit: 'Hz',
    min: F_MIN,
    max: F_MAX,
    v: 1760,
    ph: '例 1k',
    list: fList(),
    log: true,
    jump: 10,
    bad: '数を入れてください（例 440・1k）',
    pre: [
      [440, '440'],
      [1760, '1760'],
      [5000, '5k'],
      [12000, '12k'],
    ],
  },
  {
    k: 'swd',
    nm: 'スイープの時間',
    sym: '',
    name: 'スイープの時間',
    sub: '100 Hz から 20 kHz まで上がる時間',
    unit: 's',
    min: 2,
    max: 60,
    v: 10,
    ph: '例 10',
    list: [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 30, 40, 60],
    log: true,
    notation: 'plain',
    inputmode: 'decimal',
    bad: '数を入れてください（例 10）',
    pre: [
      [3, '3'],
      [10, '10'],
      [30, '30'],
    ],
  },
  {
    k: 'vol',
    nm: '音量',
    sym: '',
    name: '音量',
    sub: '',
    unit: 'dB',
    min: -60,
    max: 0,
    v: -31,
    ph: '例 -20',
    list: linList(-60, 0, 1),
    jump: 6,
    sign: 'any',
    notation: 'plain',
    inputmode: 'decimal',
    format: { input: (v) => sig(v, 3), view: dB, step: dB, text: (v) => `${dB(v)} dB` },
    bad: '数を入れてください（例 -20）',
    pre: [
      [-40, '−40'],
      [-30, '−30'],
      [-20, '−20'],
      [-10, '−10'],
    ],
  },
];

export const WAVE_CH: readonly (readonly [WaveId, string] | readonly [WaveId, string, string])[] = [
  ['sine', '正弦波', '倍音のない音'],
  ['tri', '三角波', '奇数の倍音が速く小さくなる音'],
  ['square', '矩形波', '奇数の倍音が限りなく続く音'],
  ['pulse', 'パルス波', '1 周期の 1/4 だけ +1 になる波'],
  ['saw', 'のこぎり波', 'すべての倍音が限りなく続く音'],
  ['clip', 'クリップした正弦波', '正弦波を 4 倍に増幅して ±1 でクリップ'],
];
export const RATE_CH = [
  [1, '1 倍'],
  [2, '2 倍'],
  [4, '4 倍'],
  [8, '8 倍'],
  [16, '16 倍'],
] as const;
export const LPF_CH = [
  ['0', 'なし'],
  ['1', 'あり'],
] as const;
export type Stage = 'gen' | 'flt' | 'out';
export const STAGE_CH = [
  ['gen', '生成'],
  ['flt', 'フィルタ後'],
  ['out', '出力'],
] as const;
