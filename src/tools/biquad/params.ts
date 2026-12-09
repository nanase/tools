/** 双2次フィルタの入力の定義（フィルタの種類と数値の行） */
import type { FilterType } from '@lib/dsp/biquad';
import { botRow, DB, dbT, FS0, fcList, fsRow, HZ, volRow } from '@lib/dsp/filter-params';
import { linList, pow2List, prevOf } from '@lib/num/eseries';
import { clampFix, hzText as hzT, type ParamDef, type ParamFormat, type ParamPatch } from '@lib/ui/param-def';

export interface TypeDef {
  v: FilterType;
  /** 略称（チップ） */
  ab: string;
  t: string;
  /** 増幅量 G を使う */
  g?: boolean;
}

export const TYPES: readonly TypeDef[] = [
  { v: 'lowpass', ab: 'LPF', t: 'ローパスフィルタ' },
  { v: 'highpass', ab: 'HPF', t: 'ハイパスフィルタ' },
  { v: 'bandpass', ab: 'BPF', t: 'バンドパスフィルタ' },
  { v: 'bandstop', ab: 'BSF', t: 'バンドストップ（ノッチ）フィルタ' },
  { v: 'lowshelf', ab: 'LSF', t: 'ローシェルフフィルタ', g: true },
  { v: 'highshelf', ab: 'HSF', t: 'ハイシェルフフィルタ', g: true },
  { v: 'peaking', ab: 'PEQ', t: 'ピーキングフィルタ', g: true },
  { v: 'allpass', ab: 'APF', t: 'オールパスフィルタ' },
];
export const typeOf = (v: string): TypeDef => TYPES.find((t) => t.v === v) ?? TYPES[0];

/* ---------- 表記 ---------- */
const SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** 上付きの数字（2¹⁶ など） */
export const sup = (n: number): string => String(n).replace(/\d/g, (c) => SUPS[Number(c)]);
/** 点数: 65536 以上は 2 の累乗で短く書く */
const nS = (v: number): string => (v >= 65536 ? `2${sup(Math.round(Math.log2(v)))}` : String(v));
const COUNT: ParamFormat = { input: String, step: nS, text: String };

/* ---------- 値の並び ---------- */
/** fc の範囲・並び・補正は fs で決まる（fs が変わるたびに update する） */
export function fcPatch(fs: number): ParamPatch {
  const h = fs / 2,
    list = fcList(fs);
  return {
    max: h,
    list,
    sub: `fs/2 = ${hzT(h)} 未満`,
    fix: (v) => {
      if (v < 1) return [1, `${hzT(v)} は範囲外のため下限 1 Hz にしました`];
      if (v >= h * (1 - 1e-9)) {
        const w = prevOf(list, h) ?? list[0];
        return [w, `fs/2 = ${hzT(h)} 未満にするため ${hzT(w)} にしました`];
      }
      return [v, ''];
    },
  };
}

/** Q: √2 刻み 0.011 … 128 */
const QLIST = Array.from({ length: 28 }, (_, i) => 2 ** ((i - 13) / 2));
export type Key = 'fc' | 'q' | 'g' | 'fs' | 'vol' | 'n' | 'bot' | 'np';

/** インパルス応答の表示長 L の選択肢（グラフの 8 div に入れるサンプル数）と初期値。解析長 N を超えるものは選べない */
export const LENS = pow2List(3, 12);
export const L0 = 256;

type Def = ParamDef & { k: Key };

const DEFS: Def[] = [
  {
    k: 'fc',
    nm: 'fc',
    sym: '<i>f</i><sub>c</sub>',
    name: 'カットオフ周波数',
    sub: '',
    unit: 'Hz',
    min: 1,
    max: FS0 / 2,
    v: 1000,
    ph: '例 1.5k',
    log: true,
    jump: 10,
    sig: 5,
    format: HZ,
    pre: [
      [10, '10'],
      [100, '100'],
      [1e3, '1k'],
      [1e4, '10k'],
    ],
    ...fcPatch(FS0),
  },
  {
    k: 'q',
    nm: 'Q',
    sym: '<i>Q</i>',
    name: 'Q 値',
    sub: '鋭さ（帯域幅の逆数）',
    unit: '',
    min: 0.01,
    max: 128,
    v: Math.SQRT1_2,
    ph: '例 0.707',
    list: QLIST,
    log: true,
    jump: 2,
    notation: 'plain',
    sig: 4,
    fix: clampFix(0.01, 128, (v) => String(Number(v.toPrecision(4)))),
    pre: [
      [0.5, '0.5'],
      [Math.SQRT1_2, '0.7071'],
      [1, '1'],
      [Math.SQRT2, '1.414'],
      [2, '2'],
      [4, '4'],
      [8, '8'],
      [16, '16'],
    ],
  },
  {
    k: 'g',
    nm: 'G',
    sym: '<i>G</i>',
    name: '増幅量',
    sub: 'LSF・HSF・PEQ で使う',
    unit: 'dB',
    min: -40,
    max: 40,
    v: 6,
    ph: '例 −6',
    list: linList(-40, 40, 0.5),
    jump: 10,
    sign: 'any',
    format: DB,
    fix: clampFix(-40, 40, dbT),
    pre: [
      [-9, '−9'],
      [-6, '−6'],
      [-3, '−3'],
      [0, '0'],
      [3, '+3'],
      [6, '+6'],
      [9, '+9'],
    ],
  },
  fsRow('係数を求める基準', 10, [
    [22050, '22.05k'],
    [32e3, '32k'],
    [44100, '44.1k'],
    [48e3, '48k'],
    [88200, '88.2k'],
    [96e3, '96k'],
    [192e3, '192k'],
  ]),
  volRow('入力の大きさ（0 dB = フルスケールのホワイトノイズと同じ実効値）', -10),
  {
    k: 'n',
    nm: 'N',
    sym: '<i>N</i>',
    name: 'インパルス長',
    sub: 'グラフと計算結果の FFT 点数',
    unit: '',
    min: 256,
    max: 32768,
    v: 1024,
    ph: '例 4096',
    list: pow2List(8, 15),
    log: true,
    snap: true,
    jump: 2,
    format: COUNT,
    pre: [],
  },
  botRow('周波数特性のグラフの縦軸の下端', -150, 0, -60, '例 −90'),
  {
    k: 'np',
    nm: 'N′',
    sym: '<i>N</i>′',
    name: '精密計算の長さ',
    sub: '「精密計算」で使うインパルス長（FFT 点数）',
    unit: '',
    min: 65536,
    max: 2 ** 24,
    v: 65536,
    ph: '例 65536',
    list: pow2List(16, 24),
    log: true,
    snap: true,
    jump: 2,
    format: COUNT,
    pre: [],
  },
];

/** ‹ › の読み上げは「fc を 1 つ上の …」（並びの行の既定「fc を1 つ上の」に空白を足す） */
export const PARAMS: Def[] = DEFS.map((d) => ({ stepLabel: ' ', ...d }));
