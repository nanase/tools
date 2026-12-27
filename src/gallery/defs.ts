/** 部品の見本ページ（src/gallery/）の数値の行と選択肢。.astro の描画と、ブラウザで動く各ページの script の両方で使う */
import { linList } from '@lib/num/eseries';
import type { ChoiceList } from '@lib/ui/choice';
import { intMinus, linDef, type ParamDef, type ParamFormat } from '@lib/ui/param-def';

const DB: ParamFormat = {
  input: intMinus,
  step: (v) => (v > 0 ? '+' : '') + intMinus(v),
  text: (v) => `${intMinus(v)} dB`,
};

/** 抵抗（E 系列。SeriesSwitch の切替に従う） */
const R: ParamDef = {
  k: 'r',
  nm: 'R1',
  sym: '<i>R</i><sub>1</sub>',
  name: '抵抗',
  sub: '項目名の吹き出しに出す補足',
  unit: 'Ω',
  min: 10,
  max: 1e6,
  v: 4700,
  ph: '例 4.7k',
  pre: [
    [1e3, '1k'],
    [4700, '4.7k'],
    [1e4, '10k'],
  ],
};

/** 一様な刻みの行（dB） */
const gain = (k: string, name: string): ParamDef => ({
  k,
  nm: 'G',
  sym: '<i>G</i>',
  name,
  sub: '一様な刻みの行',
  unit: 'dB',
  min: -24,
  max: 24,
  v: 0,
  ph: '例 −6',
  list: linList(-24, 24, 1),
  sign: 'any',
  format: DB,
  pre: [],
});

/** 汎用の部品のページの数値の行。状態は index.astro の script が ParamGroup で付ける */
export const PARAMS: readonly ParamDef[] = [
  R,
  gain('g', '既定'),
  gain('gm', '既定値と違う'),
  gain('gn', '強調のメッセージ'),
  gain('ge', '警告'),
  gain('go', '無効'),
];

/** 既定値と違う行に入れる値 */
export const MOD_GAIN = -6;

export const SHORT: ChoiceList = [
  ['a', 'サイン', '正弦波'],
  ['b', '矩形', '矩形波'],
  ['c', '三角', '三角波'],
];

export const LONG: ChoiceList = [
  ['a', '直接形 I', '直接形 I'],
  ['b', '直接形 II（転置）', '転置した直接形 II'],
  ['c', '状態変数', '状態変数フィルタ'],
];

export const CHIPS: ChoiceList = [
  ['a', '64'],
  ['b', '128'],
  ['c', '256'],
  ['d', '512'],
  ['e', '1024'],
  ['f', '2048'],
  ['g', '4096'],
];

/** 楽器のパネルのページの数値の行（RoomPanel の聴く位置と「演奏」パネルの行） */
export const DIST: ParamDef = linDef({
  k: 'dist',
  nm: 'r',
  sym: '<i>r</i>',
  name: '聴く位置',
  sub: '楽器から聴き手までの距離',
  unit: 'm',
  min: 1,
  max: 30,
  v: 4.5,
  ph: '例 4.5',
  step: 0.5,
  big: 2,
});
export const TEMPO: ParamDef = linDef({
  k: 'tempo',
  nm: 'T',
  sym: '',
  name: 'テンポ',
  sub: '曲の速さ',
  unit: '%',
  min: 25,
  max: 200,
  v: 100,
  ph: '例 100',
  step: 5,
  big: 25,
});
export const INSTRUMENT_PARAMS: readonly ParamDef[] = [DIST, TEMPO];

/** 「音の波形」パネルの表示の種類と、表示する長さ */
export const VIEWS: ChoiceList = [
  ['yt', '波形', '1 m 先の音圧の時間変化'],
  ['sp', 'スペクトル', '周波数ごとの大きさ'],
];
export const SPANS = [0.02, 0.2, 2] as const;
