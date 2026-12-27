/** 入力のパネル（テスト信号）とモニタのパネルの入力の定義。オシロスコープとスペクトラムアナライザで共有する */
import { linList } from '@lib/num/eseries';
import { intMinus as dbIn, type ParamDef, type ParamFormat } from '@lib/ui/param-def';

export type InKey = 'tf' | 'vol';

const DB: ParamFormat = { input: dbIn, step: (v) => (v > 0 ? '+' : '') + dbIn(v), text: (v) => `${dbIn(v)} dB` };

/** テスト信号の周波数（CH1）。E12 の並び */
export const TF_PARAM: ParamDef & { k: InKey } = {
  k: 'tf',
  nm: 'f',
  sym: '<i>f</i>',
  name: '周波数',
  sub: 'CH1 の周波数。CH2 は周波数比で決まる',
  unit: 'Hz',
  min: 20,
  max: 20000,
  v: 1000,
  series: 12,
  ph: '例 1k',
  bad: '数値を入力してください（例: 440・1k・1k5・1e3）。',
  pre: [
    [100, '100'],
    [440, '440'],
    [1e3, '1k'],
    [5e3, '5k'],
  ],
};

/** モニタの音量（JJY のページの音量と同じ範囲） */
export const VOL_PARAM: ParamDef & { k: InKey } = {
  k: 'vol',
  nm: 'A',
  sym: '<i>A</i>',
  name: '音量',
  sub: 'スピーカの出力レベル（0 dB で入力と同じ大きさ）',
  unit: 'dB',
  min: -60,
  max: 0,
  v: -30,
  ph: '例 −20',
  list: linList(-60, 0, 1),
  jump: 6,
  sign: 'any',
  format: DB,
  fix: (v) => {
    const c = Math.min(0, Math.max(-60, v)),
      w = Math.round(c);
    return [w, c === v ? '' : `${dbIn(v)} dB は範囲外のため${w === 0 ? '上限' : '下限'} ${dbIn(w)} dB にしました。`];
  },
  bad: '数値を入力してください（例: −6・−20）。',
  pre: [],
};

/** 初期値を変えた音量（曲を聴くページは大きめにする） */
export const volParam = (v: number): ParamDef & { k: InKey } => ({ ...VOL_PARAM, v });

/** テスト信号の周波数比 CH1 : CH2（リサジュー図形の形） */
export const RATIOS = ['1:1', '1:2', '2:3', '3:4', '1:3'] as const;
/** テスト信号の CH2 の位相（度） */
export const PHASES = [0, 45, 90, 135, 180] as const;
