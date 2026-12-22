/**
 * 数値の欄（ParamRow と ParamGroup）の定義と、条件（Setup）との対応。
 * 値は条件が持つので、ParamGroup では保存しない（保存は saved.ts）。欄には単位まで出す
 */
import { volParam } from '@lib/audio/listen-params';
import { minus } from '@lib/num/format';
import type { ParamDef } from '@lib/ui/param-def';
import type { Setup } from './setup';

export type Key =
  | 'pkW'
  | 'f'
  | 'm'
  | 'bw'
  | 'antDeg'
  | 'ifbw'
  | 'tune'
  | 'bPkW'
  | 'bHz'
  | 'cPkW'
  | 'stormRate'
  | 'buzzDbuv'
  | 'buzzDeg';
type Def = ParamDef & { k: Key };

/** 送信の電力の並び [kW] */
const POWERS = [0.1, 0.3, 1, 3, 5, 10, 20, 50, 100, 300, 500];
/** 中波の放送の周波数 [kHz]。531〜1602 kHz の 9 kHz おき */
export const CHANNELS: readonly number[] = Array.from({ length: 120 }, (_, i) => 531 + 9 * i);
/** IF の帯域幅の並び [kHz] */
const IF_WIDTHS = [2.4, 3, 4, 5, 6, 8, 10, 12, 15];

/** a から b まで step おきの並び。小数の誤差を丸める */
const range = (a: number, b: number, step: number): number[] => {
  const n = Math.round((b - a) / step);
  return Array.from({ length: n + 1 }, (_, i) => Number((a + i * step).toFixed(4)));
};

const kW = (v: number) => `${v < 1 ? v.toFixed(1) : v} kW`;
const kHz1 = (v: number) => `${v.toFixed(1)} kHz`;
const deg = (v: number) => `${Math.round(v)}°`;
const signed = (v: number) => (Math.abs(v) < 0.05 ? '0.0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`);

/** 並びから選ぶ行。欄には単位まで出す */
const listed = (
  d: Pick<Def, 'k' | 'nm' | 'name' | 'unit' | 'v' | 'ph'> & { list: readonly number[]; jump?: number },
  text: (v: number) => string,
  pre: readonly number[] = d.list,
): Def => ({
  sym: '',
  sub: '',
  min: d.list[0],
  max: d.list[d.list.length - 1],
  snap: true,
  notation: 'plain',
  sign: 'nonneg',
  ...d,
  format: { input: (v) => minus(String(v)), view: text, text },
  pre: pre.map((v) => [v, text(v)]),
});

export const POWER = listed(
  { k: 'pkW', nm: '送信電力', name: '電力', unit: '', v: 100, ph: '例 100', list: POWERS, jump: 3 },
  kW,
);
export const FREQ = listed(
  { k: 'f', nm: '周波数', name: '周波数', unit: 'kHz', v: 1062, ph: '例 1062', list: CHANNELS, jump: 10 },
  (v) => `${Math.round(v)} kHz`,
  [531, 594, 693, 828, 954, 1062, 1134, 1242, 1422, 1602],
);
export const DEPTH = listed(
  {
    k: 'm',
    nm: '変調度',
    name: '変調度',
    unit: '%',
    v: 80,
    ph: '例 80',
    list: range(10, 150, 5),
    jump: 4,
  },
  (v) => `${Math.round(v)} %`,
  [30, 50, 80, 100, 130],
);
export const AUDIO_BW = listed(
  {
    k: 'bw',
    nm: '音声帯域',
    name: '音声帯域',
    unit: 'kHz',
    v: 7.5,
    ph: '例 7.5',
    list: range(3, 10, 0.5),
    jump: 2,
  },
  kHz1,
  [3, 4.5, 6, 7.5, 10],
);
export const ANT_DEG = listed(
  { k: 'antDeg', nm: 'アンテナの向き', name: '向き', unit: '°', v: 90, ph: '例 90', list: range(0, 175, 5), jump: 9 },
  deg,
  [0, 45, 90, 135],
);
export const IFBW = listed(
  {
    k: 'ifbw',
    nm: 'IF 帯域',
    name: 'IF 帯域',
    unit: 'kHz',
    v: 6,
    ph: '例 6',
    list: IF_WIDTHS,
  },
  kHz1,
);
export const TUNE = listed(
  {
    k: 'tune',
    nm: '同調のずれ',
    name: '同調',
    unit: 'kHz',
    v: 0,
    ph: '例 0.5',
    list: range(-4.5, 4.5, 0.1),
    jump: 5,
  },
  (v) => `${signed(v)} kHz`,
  [-4.5, -2, -1, 0, 1, 2, 4.5],
);
TUNE.sign = 'any';
export const B_POWER = listed(
  { k: 'bPkW', nm: 'B 局の電力', name: 'B 局の電力', unit: '', v: 100, ph: '例 100', list: POWERS, jump: 3 },
  kW,
);
export const B_OFFSET = listed(
  {
    k: 'bHz',
    nm: 'B 局の周波数のずれ',
    name: 'B 局の周波数のずれ',
    unit: 'Hz',
    v: 4,
    ph: '例 4',
    list: [0, 1, 2, 4, 8, 15, 30, 60],
  },
  (v) => `${Math.round(v)} Hz`,
);
export const C_POWER = listed(
  { k: 'cPkW', nm: 'C 局の電力', name: 'C 局の電力', unit: '', v: 20, ph: '例 20', list: POWERS, jump: 3 },
  kW,
);
export const STORM_RATE = listed(
  {
    k: 'stormRate',
    nm: '雷の回数',
    name: '雷の回数',
    unit: '',
    v: 30,
    ph: '例 30',
    list: [5, 10, 20, 30, 60, 120],
  },
  (v) => `${Math.round(v)} 回/分`,
);
export const BUZZ_LEVEL = listed(
  {
    k: 'buzzDbuv',
    nm: '家電の雑音の強さ',
    name: '家電の雑音',
    unit: 'dB',
    v: 45,
    ph: '例 45',
    list: range(20, 70, 5),
  },
  (v) => `${Math.round(v)} dBµV/m`,
  [20, 30, 45, 60, 70],
);
export const BUZZ_DEG = listed(
  {
    k: 'buzzDeg',
    nm: '家電の向き',
    name: '家電の向き',
    unit: '°',
    v: 50,
    ph: '例 50',
    list: range(0, 355, 5),
    jump: 9,
  },
  deg,
  [0, 90, 180, 270],
);

/** 音量の行。ほかの音の出るページと同じ形で、これだけは ParamGroup が保存する */
export const VOL = volParam(-12);

export const DEFS: readonly Def[] = [
  POWER,
  FREQ,
  DEPTH,
  AUDIO_BW,
  ANT_DEG,
  IFBW,
  TUNE,
  B_POWER,
  B_OFFSET,
  C_POWER,
  STORM_RATE,
  BUZZ_LEVEL,
  BUZZ_DEG,
];

/** 条件から欄の値を読む・欄の値を条件へ書く */
export const BIND: Record<Key, { get: (s: Setup) => number; set: (s: Setup, v: number) => void }> = {
  pkW: {
    get: (s) => s.pkW,
    set: (s, v) => {
      s.pkW = v;
    },
  },
  f: {
    get: (s) => s.f,
    set: (s, v) => {
      s.f = v;
    },
  },
  m: {
    get: (s) => Math.round(s.m * 100),
    set: (s, v) => {
      s.m = v / 100;
    },
  },
  bw: {
    get: (s) => s.bw / 1000,
    set: (s, v) => {
      s.bw = Math.round(v * 1000);
    },
  },
  antDeg: {
    get: (s) => s.antDeg,
    set: (s, v) => {
      s.antDeg = v;
    },
  },
  ifbw: {
    get: (s) => s.ifbw / 1000,
    set: (s, v) => {
      s.ifbw = Math.round(v * 1000);
    },
  },
  tune: {
    get: (s) => Number((s.tune / 1000).toFixed(1)),
    set: (s, v) => {
      s.tune = Math.round(v * 1000);
    },
  },
  bPkW: {
    get: (s) => s.b.pkW,
    set: (s, v) => {
      s.b.pkW = v;
    },
  },
  bHz: {
    get: (s) => s.b.dHz,
    set: (s, v) => {
      s.b.dHz = v;
    },
  },
  cPkW: {
    get: (s) => s.c.pkW,
    set: (s, v) => {
      s.c.pkW = v;
    },
  },
  stormRate: {
    get: (s) => s.stormRate,
    set: (s, v) => {
      s.stormRate = v;
    },
  },
  buzzDbuv: {
    get: (s) => s.buzzDbuv,
    set: (s, v) => {
      s.buzzDbuv = v;
    },
  },
  buzzDeg: {
    get: (s) => s.buzzDeg,
    set: (s, v) => {
      s.buzzDeg = v;
    },
  },
};
