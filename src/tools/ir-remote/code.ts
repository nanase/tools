/** ボタンの番号を、光を出す時間と止める時間の並びにする。時間の単位は µs */
export type Fmt = 'nec' | 'aeha';

export interface Btn {
  id: string;
  name: string;
  n: number;
}
/** 番号は説明用に決めたもの */
export const POWER = 16;
export const VOL_UP = 32;
export const VOL_DOWN = 33;
export const BTNS: readonly Btn[] = [
  { id: 'pw', name: '電源', n: POWER },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ id: `n${n}`, name: String(n), n })),
  { id: 'vd', name: '音量 −', n: VOL_DOWN },
  { id: 'vu', name: '音量 ＋', n: VOL_UP },
];

/** 機器の番号（説明用）。HOME は部屋のテレビ、OTHER は別の機器 */
export const HOME = 53;
export const OTHER = 82;
/** 家製協の形式で、機器の番号 16 ビットの上の 8 ビット（説明用） */
const MAKER = 44;

/** 点滅の速さ [Hz] と 1 回の時間 [µs] */
export const F0 = 38000;
export const CYC = 1e6 / F0;
/** 長さの単位 T [µs]・始まりの合図（光を出す長さと止める長さ、T の倍数）・押し続けたときに送り直す間隔 [µs] */
export const UNIT = { nec: 562, aeha: 425 } as const;
export const LEAD = { nec: [16, 8], aeha: [8, 4] } as const;
export const PERIOD = { nec: 108000, aeha: 130000 } as const;

/** ビットのまとまりの種類。dev 機器の番号・btn ボタンの番号・inv すぐ前の番号の反転・sum 確認の値・sub 補助 */
export type Kind = 'dev' | 'btn' | 'inv' | 'sum' | 'sub';
export interface Group {
  kind: Kind;
  name: string;
  /** 初めのビットの位置と、ビットの数 */
  from: number;
  n: number;
  v: number;
}
/** 光の区間 [始まり, 終わり] */
export type Span = readonly [number, number];
export interface Frame {
  fmt: Fmt;
  T: number;
  bits: number[];
  groups: Group[];
  /** 光を出している区間 */
  on: Span[];
  /** ビットごとの区間 */
  cell: Span[];
  /** 始まりの合図が終わる時刻 */
  lead: number;
  end: number;
}

/** 下の桁から送る */
const lsb = (v: number, n: number): number[] => Array.from({ length: n }, (_, i) => (v >> i) & 1);
export const num = (b: readonly number[]): number => b.reduce((a, v, i) => a | (v << i), 0);
/** 家製協の形式の、機器の番号 16 ビットを 4 ビットずつ排他的論理和にした値 */
export const parity = (c: number): number => (c ^ (c >> 4) ^ (c >> 8) ^ (c >> 12)) & 15;
/** 機器の番号。家製協の形式では 16 ビットになる */
export const deviceOf = (fmt: Fmt, dev: number): number => (fmt === 'nec' ? dev : dev | (MAKER << 8));

type Part = readonly [Kind, string, number, number];
function parts(fmt: Fmt, dev: number, n: number): readonly Part[] {
  const c = deviceOf(fmt, dev);
  if (fmt === 'nec')
    return [
      ['dev', '機器の番号', 8, c],
      ['inv', 'その反転', 8, ~c & 255],
      ['btn', 'ボタンの番号', 8, n],
      ['inv', 'その反転', 8, ~n & 255],
    ];
  const p = parity(c);
  const sub = 1;
  return [
    ['dev', '機器の番号', 16, c],
    ['sum', '確認', 4, p],
    ['sub', '補助', 4, sub],
    ['btn', 'ボタンの番号', 8, n],
    ['sub', '補助', 8, 0],
    ['sum', '確認の値', 8, p ^ (sub << 4) ^ n],
  ];
}

export function frameOf(fmt: Fmt, dev: number, n: number): Frame {
  const bits: number[] = [];
  const groups: Group[] = [];
  for (const [kind, name, len, v] of parts(fmt, dev, n)) {
    groups.push({ kind, name, from: bits.length, n: len, v });
    bits.push(...lsb(v, len));
  }
  const T = UNIT[fmt];
  const [a, b] = LEAD[fmt];
  const lead = (a + b) * T;
  const on: Span[] = [[0, a * T]];
  const cell: Span[] = [];
  let t = lead;
  for (const v of bits) {
    const d = (v ? 4 : 2) * T;
    on.push([t, t + T]);
    cell.push([t, t + d]);
    t += d;
  }
  on.push([t, t + T]);
  return { fmt, T, bits, groups, on, cell, lead, end: t + T };
}
