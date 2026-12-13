/**
 * フィルタのページ（biquad・fir・iir・pole-zero）が共有する入力の定義。ParamDef（lib/ui/param-def.ts）の形で書く。
 * - 表記: 周波数（HZ）と dB（DB）。HZ は pcb-coil も読む
 * - 周波数の並び: R10（ISO 266 の 1/3 オクターブ）と、fs の候補
 * - 数値の行: サンプリング周波数（fsRow）・音量（volRow）・振幅グラフの下端（botRow）。ページごとの違いは引数で渡す
 */
import { linList } from '@lib/num/eseries';
import { parts } from '@lib/num/format';
import { clampFix, fixedMinus, hzInput, hzText, type ParamDef, type ParamFormat } from '@lib/ui/param-def';

/** サンプリング周波数の既定 [Hz] */
export const FS0 = 48e3;

/* ---------- 表記 ---------- */
/** 周波数: 入力欄は hzInput、刻みは接頭辞つき 4 桁 */
export const HZ: ParamFormat = { input: hzInput, step: (v) => parts(v, '', 4).join(''), text: hzText };
/** dB: 小数 2 桁まで */
export const dbIn = (v: number): string => fixedMinus(v, 2);
export const dbT = (v: number): string => `${dbIn(v)} dB`;
export const DB: ParamFormat = { input: dbIn, step: (v) => (v > 0 ? '+' : '') + dbIn(v), text: dbT };

/* ---------- 周波数の並び ---------- */
/** ISO 266 の 1/3 オクターブ（R10） */
const R10 = [1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8];
/** R10 の 1 Hz … 800 kHz（小さい順） */
export const R10_FREQS: readonly number[] = Array.from({ length: 6 }, (_, d) =>
  R10.map((b) => Number((b * 10 ** d).toPrecision(3))),
).flat();

/** fc の並び: 1 Hz 以上 fs/2 未満の R10 */
export const fcList = (fs: number): number[] => R10_FREQS.filter((x) => x < (fs / 2) * (1 - 1e-9));

/** fs の候補（小さい順） */
const FSLIST = [
  10, 20, 50, 100, 200, 500, 1e3, 2e3, 5e3, 8e3, 11025, 16e3, 22050, 24e3, 32e3, 44100, 48e3, 88200, 96e3, 176400,
  192e3,
];

/* ---------- 数値の行 ---------- */
/** サンプリング周波数 fs の行。min（10 か 1 kHz）以上の候補を並べる。sub は行の説明、pre は下端の刻み */
export function fsRow(sub: string, min: number, pre: ParamDef['pre']): ParamDef & { k: 'fs' } {
  return {
    k: 'fs',
    nm: 'fs',
    sym: '<i>f</i><sub>s</sub>',
    name: 'サンプリング周波数',
    sub,
    unit: 'Hz',
    min,
    max: 192e3,
    v: FS0,
    ph: '例 44.1k',
    list: FSLIST.filter((f) => f >= min),
    log: true,
    jump: 3,
    sig: 5,
    format: HZ,
    fix: clampFix(min, 192e3, hzText),
    pre,
  };
}

/** 音量の行（−80 … 30 dB）。v は初期値、format は数値の表記（範囲外のメッセージも format.text で書く） */
export function volRow(sub: string, v: number, format: ParamFormat = DB): ParamDef & { k: 'vol' } {
  return {
    k: 'vol',
    nm: '音量',
    sym: '',
    name: '音量',
    sub,
    unit: 'dB',
    min: -80,
    max: 30,
    v,
    ph: '例 −30',
    list: linList(-80, 30, 1),
    jump: 10,
    sign: 'any',
    format,
    fix: clampFix(-80, 30, format.text ?? dbT),
    pre: [],
  };
}

/** 振幅のグラフの縦軸の下端の行（10 dB ごと）。ph は入力欄の例 */
export function botRow(sub: string, min: number, max: number, v: number, ph: string): ParamDef & { k: 'bot' } {
  return {
    k: 'bot',
    nm: 'Amin',
    sym: '<i>A</i><sub>min</sub>',
    name: '最小振幅',
    sub,
    unit: 'dB',
    min,
    max,
    v,
    ph,
    list: linList(min, max, 10),
    jump: 3,
    sign: 'any',
    format: DB,
    fix: clampFix(min, max, dbT),
    pre: [],
  };
}
