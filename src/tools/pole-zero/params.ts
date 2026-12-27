/** 極と零点のページの入力の定義（数値の行・選択肢・プリセット） */
import { botRow, fsRow, HZ, R10_FREQS, volRow } from '@lib/dsp/filter-params';
import { linList, pow2List } from '@lib/num/eseries';
import { clampFix, hzText as hzT, type ParamDef, type ParamFormat, sigMinus } from '@lib/ui/param-def';
import { type GainMode, polar, type Spot } from './pz';

/* ---------- 表記 ---------- */
const num = (v: number): string => sigMinus(v, 6);
const NUM: ParamFormat = { input: num, step: (v) => sigMinus(v), text: num };
const degT = (v: number): string => `${num(v)}°`;
const DEG: ParamFormat = { input: num, step: num, text: degT };

/* ---------- 選んだ点の位置（保存しない。点の並びと一緒に保存する） ---------- */
export type SelKey = 'r' | 'th';

/** 半径の上限（z 平面の表示は 4.5 まで） */
export const RMAX = 4;
/** 半径の並び: 単位円の近くを細かく */
const RLIST = [
  ...linList(0, 0.8, 0.05),
  ...linList(0.82, 0.9, 0.02),
  ...linList(0.91, 0.98, 0.01),
  ...linList(0.982, 0.998, 0.002),
  1,
  ...linList(1.002, 1.01, 0.002),
  ...linList(1.02, 1.1, 0.02),
  ...linList(1.15, 2, 0.05),
  ...linList(2.1, RMAX, 0.1),
];

export const SEL: (ParamDef & { k: SelKey })[] = [
  {
    k: 'r',
    nm: 'r',
    sym: '<i>r</i>',
    name: '半径',
    sub: '原点からの距離。極は 1 以上で不安定',
    unit: '',
    min: 0,
    max: RMAX,
    v: 0.9,
    ph: '例 0.95',
    list: RLIST,
    jump: 5,
    sign: 'nonneg',
    notation: 'plain',
    sig: 6,
    format: NUM,
    fix: clampFix(0, RMAX, num),
    stepLabel: ' ',
    inputmode: 'decimal',
    pre: [
      [0, '0'],
      [0.5, '0.5'],
      [0.9, '0.9'],
      [0.99, '0.99'],
      [1, '1'],
    ],
  },
  {
    k: 'th',
    nm: 'θ',
    sym: '<i>θ</i>',
    name: '角度',
    sub: '実軸の正の向きからの角度。180° が fs/2',
    unit: '°',
    min: 0,
    max: 180,
    v: 45,
    ph: '例 30',
    lin: { step: 1, big: 15 },
    sign: 'nonneg',
    notation: 'plain',
    sig: 6,
    format: DEG,
    fix: clampFix(0, 180, degT),
    inputmode: 'decimal',
    pre: [
      [0, '0'],
      [45, '45'],
      [90, '90'],
      [135, '135'],
      [180, '180'],
    ],
  },
];

/* ---------- 設定（保存する） ---------- */
export type Key = 'fs' | 'bot' | 'vol' | 'sf';

/** 鋸歯状波の周波数の並び: R10 の 20 Hz … 2 kHz */
const SAWLIST = R10_FREQS.filter((f) => f >= 20 && f <= 2e3);

const DEFS: (ParamDef & { k: Key })[] = [
  fsRow('周波数の目盛りと共振の周波数の基準', 10, [
    [22050, '22.05k'],
    [44100, '44.1k'],
    [48e3, '48k'],
    [96e3, '96k'],
  ]),
  botRow('周波数特性のグラフの縦軸の下端', -150, 0, -60, '例 −90'),
  volRow('入力の音の大きさ（0 dB = フルスケール）', -27),
  {
    k: 'sf',
    nm: 'f0',
    sym: '<i>f</i><sub>0</sub>',
    name: '鋸歯状波の周波数',
    sub: '鋸歯状波の基本周波数',
    unit: 'Hz',
    min: 20,
    max: 2e3,
    v: 110,
    ph: '例 220',
    list: SAWLIST,
    log: true,
    jump: 3,
    sig: 5,
    format: HZ,
    fix: clampFix(20, 2e3, hzT),
    pre: [
      [55, '55'],
      [110, '110'],
      [220, '220'],
      [440, '440'],
    ],
  },
];

/** ‹ › の読み上げは「fs を 1 つ上の …」（並びの行の既定に空白を足す） */
export const PARAMS: (ParamDef & { k: Key })[] = DEFS.map((d) => ({ stepLabel: ' ', ...d }));

/* ---------- 選択肢 ---------- */
export const GAINS: readonly (readonly [GainMode, string, string])[] = [
  ['one', '1', '振幅は零点までの長さの積 ÷ 極までの長さの積'],
  ['peak', '最大を 0 dB', '振幅の最大が 0 dB になる k'],
  ['dc', '直流を 0 dB', '直流（ω = 0）の振幅が 0 dB になる k'],
];
export const GAIN0: GainMode = 'one';

/** インパルス応答の表示長（グラフの 8 div に入れるサンプル数） */
export const LENS = pow2List(4, 11);
export const L0 = 64;

export type Src = 'noise' | 'saw';
export const SRCS: readonly (readonly [Src, string, string])[] = [
  ['noise', 'ノイズ', 'ホワイトノイズ'],
  ['saw', '鋸歯状波', '鋸歯状波（倍音を多く含む）'],
];

/* ---------- プリセット ---------- */
const D = Math.PI / 180;
const pair = (k: Spot['k'], r: number, deg: number): Spot => polar(k, r, deg * D);

/** 4 次のバターワースの低域通過（双一次変換、fc = fs/8）の極 */
function butter4(): Spot[] {
  /* 周波数を前もってゆがめたアナログの極 s = Ωc e^{jφ}、a = s / 2fs = tan(ωc / 2) e^{jφ} */
  const t = Math.tan(Math.PI / 8),
    out: Spot[] = [];
  for (const phi of [(5 * Math.PI) / 8, (7 * Math.PI) / 8]) {
    const ar = t * Math.cos(phi),
      ai = t * Math.sin(phi);
    /* z = (1 + a) / (1 − a) */
    const nr = 1 + ar,
      dr = 1 - ar,
      di = -ai,
      d2 = dr * dr + di * di;
    out.push({ k: 'p', re: (nr * dr + ai * di) / d2, im: (ai * dr - nr * di) / d2 });
  }
  return out;
}

export interface Preset {
  v: string;
  name: string;
  t: string;
  pts: () => Spot[];
}

export const PRESETS: readonly Preset[] = [
  { v: 'none', name: 'なし', t: '極も零点も置かない（H(z) = k）', pts: () => [] },
  { v: 'res', name: '共振器', t: '2 次の共振器（極の対 r = 0.95、θ = 45°）', pts: () => [pair('p', 0.95, 45)] },
  {
    v: 'notch',
    name: 'ノッチ',
    t: '単位円の上の零点で 1 つの周波数を消し、すぐ内側の極で両側を平らに',
    pts: () => [pair('z', 1, 45), pair('p', 0.95, 45)],
  },
  {
    v: 'dc',
    name: 'DC 除去',
    t: 'y[n] = x[n] − x[n − 1] + 0.95 y[n − 1]',
    pts: () => [
      { k: 'z', re: 1, im: 0 },
      { k: 'p', re: 0.95, im: 0 },
    ],
  },
  {
    v: 'lpf',
    name: 'ローパス',
    t: '4 次のバターワース（双一次変換、fc = fs/8）。零点は −1 に 4 個',
    pts: () => [...Array.from({ length: 4 }, (): Spot => ({ k: 'z', re: -1, im: 0 })), ...butter4()],
  },
  {
    v: 'ap',
    name: 'オールパス',
    t: '2 次のオールパス。零点は極を単位円で折り返した 1/r の位置（振幅は k = r² で 1）',
    pts: () => [pair('z', 1.25, 60), pair('p', 0.8, 60)],
  },
  {
    v: 'comb',
    name: 'くし形',
    t: '帰還形のくし形 y[n] = x[n] + 0.8 y[n − 8]。極は半径 0.8^(1/8) に 8 個',
    pts: () => [0, 45, 90, 135, 180].map((d) => pair('p', 0.8 ** (1 / 8), d)),
  },
  {
    v: 'ma',
    name: '移動平均',
    t: '8 点の移動平均の零点（直流を 0 dB にすると平均になる）',
    pts: () => [45, 90, 135, 180].map((d) => pair('z', 1, d)),
  },
];
export const PRESET0 = 'notch';
export const presetOf = (v: string): Preset | undefined => PRESETS.find((p) => p.v === v);
