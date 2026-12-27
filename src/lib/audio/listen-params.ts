/**
 * 聴き比べのページ（PCM・ADPCM）の入力の定義のうち、音源の周波数・入力レベル・音量の 3 行。
 * 行の見た目は components/ParamRow.astro、値の扱いは lib/ui/param.ts の ParamGroup。ページごとの違いは引数で受ける
 */
import { linList } from '@lib/num/eseries';
import { signedSig3 as dB, type ParamDef, sigText as sig } from '@lib/ui/param-def';

/* 50 Hz〜24 kHz を対数で並べ、きりのよい値に丸める */
const F_LIST = [
  ...new Set(
    Array.from({ length: 65 }, (_, i) => {
      const v = 50 * 480 ** (i / 64);
      return v < 1000 ? Math.round(v / 10) * 10 : Math.round(v / 100) * 100;
    }),
  ),
];

/** 試し音源の周波数。pre は入力の下に並べる選びやすい値 */
export const freqParam = (pre: [number, string][]): ParamDef & { k: 'f' } => ({
  k: 'f',
  nm: 'f',
  sym: '<i>f</i>',
  name: '周波数',
  sub: '正弦波とのこぎり波の基本周波数',
  unit: 'Hz',
  min: 50,
  max: 24000,
  v: 440,
  ph: '例 1k',
  list: F_LIST,
  log: true,
  bad: '数値を入力してください（例: 440・1k）。',
  pre,
});

/** 入力レベル（音源に掛ける） */
export const levelParam = (): ParamDef & { k: 'lv' } => ({
  k: 'lv',
  nm: '入力',
  sym: '',
  name: '入力レベル',
  sub: 'フルスケールが 0 dB',
  unit: 'dB',
  min: -60,
  max: 6,
  v: -3,
  ph: '例 −6',
  list: linList(-60, 6, 1),
  jump: 6,
  sign: 'any',
  notation: 'plain',
  inputmode: 'decimal',
  format: { input: (v) => sig(v, 3), view: dB, step: dB, text: (v) => `${dB(v)} dB` },
  bad: '数値を入力してください（例: −6・0）。',
  pre: [
    [-40, '−40'],
    [-20, '−20'],
    [-3, '−3'],
    [0, '0'],
  ],
});

/** 試聴の音量。init は初めの値 [dB] */
export const volParam = (init: number): ParamDef & { k: 'vol' } => ({
  k: 'vol',
  nm: '音量',
  sym: '',
  name: '音量',
  sub: '',
  unit: 'dB',
  min: -60,
  max: 0,
  v: init,
  ph: '例 −20',
  list: linList(-60, 0, 1),
  jump: 6,
  sign: 'any',
  notation: 'plain',
  inputmode: 'decimal',
  format: { input: (v) => sig(v, 3), view: dB, step: dB, text: (v) => `${dB(v)} dB` },
  bad: '数値を入力してください（例: −20）。',
  pre: [
    [-40, '−40'],
    [-30, '−30'],
    [-20, '−20'],
    [-10, '−10'],
  ],
});
