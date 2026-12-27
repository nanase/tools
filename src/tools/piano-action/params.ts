/** ピアノのアクションのページの入力の定義（整調の数値の行・打鍵・再生速度・鍵盤の速さ） */

import type { Unit } from '@lib/num/parse';
import { type ParamDef, type ParamFormat, unitFormat } from '@lib/ui/param-def';
import type { Reg } from './model';

const BAD = '数値を入力してください（例: 2・2.5）。';
const sig = (v: number, s: number) => String(Number(v.toPrecision(s))).replace('-', '−');
const plainF = (u: string): ParamFormat => unitFormat((v) => sig(v, 3), u);
function listed(
  d: Omit<ParamDef, 'min' | 'max' | 'ph' | 'pre' | 'notation' | 'bad' | 'unit'> & {
    list: readonly number[];
    unit: Unit;
    pre?: ParamDef['pre'];
  },
): ParamDef {
  return {
    ...d,
    min: d.list[0],
    max: d.list[d.list.length - 1],
    ph: `例 ${d.v}`,
    pre: d.pre ?? [[d.v, `${d.v}`, '標準']],
    notation: 'plain',
    sign: d.list[0] < 0 ? 'any' : 'pos',
    inputmode: 'decimal',
    bad: BAD,
    format: plainF(d.unit),
  };
}

/** 整調の行。長さは mm、ばねは % */
export type RegKey = 'dip' | 'blow' | 'letoff' | 'drop' | 'check' | 'spring';
export const REGS: ParamDef[] = [
  listed({
    k: 'dip',
    nm: '鍵の深さ',
    sym: '',
    name: '鍵の深さ',
    sub: '鍵の前が沈む深さ。フロントレールのフェルトの厚さで合わせる。Hirschkorn の整調の目標は 10 mm',
    unit: 'mm',
    v: 10,
    list: [8, 8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12],
  }),
  listed({
    k: 'blow',
    nm: '打弦距離',
    sym: '',
    name: '打弦距離',
    sub: '止まっているハンマーの頭から弦までの距離。目安は 45〜47 mm で、Hirschkorn の整調の目標は 48 mm。ここでは弦の高さを変える',
    unit: 'mm',
    v: 48,
    list: [40, 42, 44, 45, 46, 47, 48, 49, 50, 52, 54, 56],
  }),
  listed({
    k: 'letoff',
    nm: 'レットオフ',
    sym: '',
    name: 'レットオフ',
    sub: 'ゆっくり押してジャックが抜け始める位置（ハンマーと弦の距離）。目安は 1〜3 mm。0 以下では抜ける前にハンマーが弦に着く',
    unit: 'mm',
    v: 2,
    list: [-1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12],
  }),
  listed({
    k: 'drop',
    nm: 'ドロップ',
    sym: '',
    name: 'ドロップ',
    sub: 'ゆっくり押してレバーがドロップねじに当たる位置（ハンマーと弦の距離）。Hirschkorn の整調の目標は 3 mm',
    unit: 'mm',
    v: 3,
    list: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10],
  }),
  listed({
    k: 'check',
    nm: 'バックチェック',
    sym: '',
    name: 'バックチェック',
    sub: '鍵を押したまま、落ちたハンマーの尾を受け止める位置（ハンマーと弦の距離）。Hirschkorn の整調の目標は 15 mm',
    unit: 'mm',
    v: 15,
    list: [8, 10, 12, 14, 15, 16, 18, 20, 25, 30, 35, 40, 45],
  }),
  listed({
    k: 'spring',
    nm: 'レペティションのばね',
    sym: '',
    name: 'レペティションのばね',
    sub: 'レペティションレバーを押し上げるばねの強さ。Hirschkorn の値（0.073 N·m/rad）に対する割合',
    unit: '%',
    v: 100,
    list: [5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 140, 160, 180, 200],
  }),
];

/** 欄の値（mm・%）をモデルの単位（m・割合）に */
export const toReg = (v: Record<RegKey, number>): Reg => ({
  dip: v.dip / 1000,
  blow: v.blow / 1000,
  letoff: v.letoff / 1000,
  drop: v.drop / 1000,
  check: v.check / 1000,
  spring: v.spring / 100,
});

/** 打鍵 */
export const TOUCHES = [
  ['forte', '強く', 'Hirschkorn の実験の力、最大 34 N'],
  ['piano', '弱く', 'Hirschkorn の実験の力、最大 4 N'],
  ['rep', '強く・連打', '強く打って鍵を半分ほど戻し、もう一度強く押す'],
] as const;

/** 見方。段階で見るときは決めた打鍵を段階ごとに再生し、鍵盤で弾くときは押した鍵に合わせてその場で動かす */
export const MODES = [
  ['steps', '段階で見る', '1 回の打鍵を段階に分けて順に再生する'],
  ['keys', '鍵盤で弾く', '鍵盤を押してその場で動かす'],
] as const;
export type Mode = (typeof MODES)[number][0];
/** 鍵盤で弾くときの打鍵。連打は自分で押し直せるので置かない */
export const KEY_TOUCHES = TOUCHES.filter(([v]) => v !== 'rep');

/** 再生の速さ。auto は段階ごとに、どの段階も 1.5〜4 秒で見せる */
export const SPEEDS = [
  ['auto', '自動', 'どの段階も 1.5〜4 秒'],
  ['100', '1/100', '実際の 1/100 の速さ'],
  ['200', '1/200', '実際の 1/200 の速さ'],
  ['500', '1/500', '実際の 1/500 の速さ'],
] as const;

/** 鍵盤を押したときの速さ（実際の何分の 1 か） */
export const KEY_SPEEDS = [
  ['1', '等倍', '実際の速さ'],
  ['2', '1/2', '実際の 1/2 の速さ'],
  ['3', '1/3', '実際の 1/3 の速さ'],
  ['5', '1/5', '実際の 1/5 の速さ'],
  ['20', '1/20', '実際の 1/20 の速さ'],
] as const;

/** 狭い画面で見せる 2 オクターブの、左端の C のオクターブ（C1〜C6）と、初めに選んでいる音（ピアノのページの鍵の番号。C4 が 60） */
export const OCT = { min: 1, max: 6, v: 3 } as const;
export const NOTE0 = 60;
export const VOL0 = -8;
