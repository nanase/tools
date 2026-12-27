/** 核種の名前・崩壊の種類の名前・半減期と割合の書式 */
import type { Nuclide } from './data';
import { JA } from './names';

/** 1 年の秒数（365.2422 日。NUBASE2020 と同じ） */
export const YEAR = 31556926;

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** 数を上付きの字にする */
export const sup = (n: number | string): string =>
  String(n)
    .replace(/\d/g, (c) => SUP[+c])
    .replace('-', '⁻');
/** 核種の記号（²³⁸U） */
export const sym = (r: Nuclide): string => (r.z === 0 ? 'n' : sup(r.a) + r.sy);
/** 核種の名前（ウラン 238） */
export const name = (r: Nuclide): string => (r.z === 0 ? '中性子' : `${JA[r.z]} ${r.a}`);

const MN: Readonly<Record<string, string>> = {
  A: 'α 崩壊',
  'B-': 'β⁻ 崩壊',
  'B+': 'β⁺ 崩壊・電子捕獲',
  EC: '電子捕獲',
  'e+': '陽電子放出',
  SF: '自発核分裂',
  'B+SF': 'β⁺ 遅発核分裂',
  'B-SF': 'β⁻ 遅発核分裂',
  p: '陽子放出',
  n: '中性子放出',
  '2p': '2 陽子放出',
  '3p': '3 陽子放出',
  '2n': '2 中性子放出',
  '3n': '3 中性子放出',
  '2B-': '二重 β⁻ 崩壊',
  '2B+': '二重 β⁺ 崩壊・電子捕獲',
  CL: 'クラスター崩壊',
  '?': '割合の不足分（崩壊の種類は不明）',
  IT: '核異性体転移',
  'EC+B+': 'β⁺ 崩壊・電子捕獲',
};
const PART: Readonly<Record<string, string>> = {
  n: '中性子',
  p: '陽子',
  A: 'α',
  d: '重陽子',
  t: '三重水素核',
  pA: '陽子・α',
};

/** 崩壊の種類の名前（α 崩壊・β⁻ 遅発中性子放出など） */
export function mname(m: string): string {
  const v = MN[m];
  if (v) return v;
  const q = /^B([+-])(\d?)(.+)$/.exec(m);
  if (q)
    return `β${q[1] === '+' ? '⁺' : '⁻'} 遅発${q[2] ? ` ${q[2]} ` : ''}${PART[q[3]] ?? q[3]}${/SF/.test(q[3]) ? '' : '放出'}`;
  return `クラスター崩壊（${m.replace(/(\d+)([A-Z][a-z]?)/g, (_, a: string, b: string) => sup(a) + b)}）`;
}

const SHORT: Readonly<Record<string, string>> = {
  A: 'α',
  'B-': 'β⁻',
  'B+': 'β⁺/EC',
  EC: 'EC',
  '?': '種類不明',
  SF: MN.SF,
  CL: MN.CL,
  'B+SF': MN['B+SF'],
  'B-SF': MN['B-SF'],
  '2B-': '2β⁻',
  '2B+': '2β⁺/EC',
};
/** ラベルに入る短い型の名前（α・β⁻・β⁺/EC。自発核分裂は略さない） */
export const mshort = (m: string): string =>
  SHORT[m] ?? m.replace('B-A', 'β⁻α').replace('B+A', 'β⁺α').replace('B-', 'β⁻').replace('B+', 'β⁺');

/** 割合（0〜1）を % で */
export function pct(p: number): string {
  if (!p) return '0 %';
  const v = p * 100;
  if (v >= 99.95 && v < 100) return '>99.9 %';
  if (v >= 10) return `${+v.toFixed(1)} %`;
  if (v >= 0.01) return `${+v.toPrecision(2)} %`;
  const e = Math.floor(Math.log10(v));
  return `${(v / 10 ** e).toFixed(0)}×10${sup(e)} %`;
}

/** 分岐に付ける短いラベル（α 35.9 %・β⁻ 仮定 18 %） */
export const elab = (e: { m: string; p: number; g: boolean }): string =>
  mshort(e.m) + (e.g ? ` 仮定 ${pct(e.p)}` : e.p < 0.995 ? ` ${pct(e.p)}` : '');

const fix = (v: number, dg: number): string => {
  const e = Math.floor(Math.log10(Math.abs(v)) + 1e-9);
  return v.toFixed(Math.max(0, Math.min(6, dg - 1 - e)));
};

/** 秒を読みやすい単位に直す。dg は有効数字 */
export function dur(s: number, dg = 3): string {
  if (s === Infinity) return '安定';
  if (s === 0) return '0 秒';
  const sci = (v: number, u: string): string => {
    let e = Math.floor(Math.log10(v) + 1e-9),
      m = (v / 10 ** e).toFixed(Math.max(0, dg - 1));
    if (+m >= 10) {
      e++;
      m = (v / 10 ** e).toFixed(Math.max(0, dg - 1));
    }
    return `${+m === 1 && dg === 1 ? '' : `${m}×`}10${sup(e)} ${u}`;
  };
  if (s < 0.9995e-9) return sci(s, '秒');
  if (s < 0.9995e-6) return `${fix(s * 1e9, dg)} ナノ秒`;
  if (s < 0.9995e-3) return `${fix(s * 1e6, dg)} マイクロ秒`;
  if (s < 0.9995) return `${fix(s * 1e3, dg)} ミリ秒`;
  if (s < 120) return `${fix(s, dg)} 秒`;
  if (s < 7200) return `${fix(s / 60, dg)} 分`;
  if (s < 172800) return `${fix(s / 3600, dg)} 時間`;
  if (s < 2 * YEAR) return `${fix(s / 86400, dg)} 日`;
  const y = s / YEAR;
  if (y < 9999.5) return `${fix(y, dg)} 年`;
  if (y < 0.99995e8) return `${fix(y / 1e4, dg)} 万年`;
  if (y < 0.99995e12) return `${fix(y / 1e8, dg)} 億年`;
  if (y < 0.99995e16) return `${fix(y / 1e12, dg)} 兆年`;
  return sci(y, '年');
}

/** 表記の有効数字の桁数（"12.32 y" なら 4） */
export const digits = (d: string): number =>
  Math.max(1, (/[\d.]+/.exec(d)?.[0] ?? '1').replace('.', '').replace(/^0+/, '').length);

/** 半減期の種類 k・秒 s・表の表記 d から、詳細に出す半減期（核異性体にも使う） */
export function hlOf(k: string, s: number | null, d: string): string {
  if (k === 'S') return '安定';
  if (k === 'P') return 'ごく短い（粒子を放出）';
  if (k === 'N' || s == null) return '不明';
  const v = dur(s, Math.min(4, digits(d)));
  if (d[0] === '~') return `約 ${v}`;
  if (k === 'L') return `${v}${d[0] === '>' ? 'より長い' : 'より短い'}`;
  return k === 'E' ? `約 ${v}（推定）` : v;
}
/** 詳細に出す半減期 */
export const hl = (r: Nuclide): string => hlOf(r.k, r.s, r.d);

/** マスとラベルに入る短い半減期 */
export const hlS = (r: Nuclide): string =>
  r.k === 'S'
    ? '安定'
    : r.s == null
      ? '不明'
      : (r.k === 'E' || r.d[0] === '~' ? '≈' : r.k === 'L' ? r.d[0] : '') +
        dur(r.s, Math.min(3, digits(r.d)))
          .replace('マイクロ秒', 'µs')
          .replace('ナノ秒', 'ns')
          .replace('ミリ秒', 'ms');

/** 原子の割合（0〜1）。0 より大きく 0.05 % 未満は「<0.05 %」 */
export const share = (p: number): string =>
  p <= 0 ? '0 %' : p < 0.0005 ? '<0.05 %' : p > 0.9995 ? '100 %' : `${(p * 100).toFixed(1)} %`;

/** 合計の欄の割合。0.05 % 未満と 99.95 % を超える値は桁を増やす */
export const shareFine = (p: number): string =>
  p > 0 && p < 0.0005
    ? p < 0.0001
      ? '<0.01 %'
      : `${(100 * p).toFixed(2)} %`
    : p > 0.9995 && p < 1 - 1e-10
      ? p > 0.9999
        ? '>99.99 %'
        : `${(100 * p).toFixed(2)} %`
      : share(p);

/** タイムラインの目盛りの短い時間（「41 億年」「6.2 µs」） */
export const durTick = (t: number): string =>
  dur(t, 2).replace(/\.0+ /, ' ').replace('マイクロ秒', 'µs').replace('ナノ秒', 'ns').replace('ミリ秒', 'ms');
