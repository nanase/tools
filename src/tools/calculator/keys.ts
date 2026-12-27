/** キーの並びと、キーがつながる線 */
import type { Key } from './machine';

/** 画面に出すキーの文字 */
export const FACE: Readonly<Record<Key, string>> = {
  '0': '0',
  '1': '1',
  '2': '2',
  '3': '3',
  '4': '4',
  '5': '5',
  '6': '6',
  '7': '7',
  '8': '8',
  '9': '9',
  '.': '.',
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
  '=': '=',
  E: 'CE',
  C: 'C',
};
/** 読み上げる名前。文字だけでは分からないものだけ */
export const SAY: Readonly<Partial<Record<Key, string>>> = {
  '.': '小数点',
  '+': '足す',
  '-': '引く',
  '*': '掛ける',
  '/': '割る',
  '=': 'イコール',
  E: 'CE（最後に入力した数を消す）',
  C: 'C（すべて消す）',
};
export const isDigit = (k: Key): boolean => /\d/.test(k);

/** キーがつながる線。d は走査の線 D1〜D9、k は入力の線（US 3,934,233 の図 4A と Table II の順） */
export const WIRE: Readonly<Record<Key, { d: number; k: 'KN' | 'KO' }>> = {
  '1': { d: 1, k: 'KN' },
  '2': { d: 2, k: 'KN' },
  '3': { d: 3, k: 'KN' },
  '4': { d: 4, k: 'KN' },
  '5': { d: 5, k: 'KN' },
  '6': { d: 6, k: 'KN' },
  '7': { d: 7, k: 'KN' },
  '8': { d: 8, k: 'KN' },
  '9': { d: 9, k: 'KN' },
  C: { d: 1, k: 'KO' },
  '=': { d: 2, k: 'KO' },
  '+': { d: 3, k: 'KO' },
  '-': { d: 4, k: 'KO' },
  '*': { d: 5, k: 'KO' },
  '/': { d: 6, k: 'KO' },
  E: { d: 7, k: 'KO' },
  '.': { d: 8, k: 'KO' },
  '0': { d: 9, k: 'KO' },
};

/** パソコンのキーボードの文字と、電卓のキー */
const FROM: Readonly<Record<string, Key>> = {
  Enter: '=',
  '=': '=',
  '+': '+',
  '-': '-',
  '*': '*',
  x: '*',
  X: '*',
  '/': '/',
  '.': '.',
  ',': '.',
  c: 'C',
  C: 'C',
  Escape: 'C',
  Delete: 'C',
  Backspace: 'E',
};
export const fromKeyboard = (key: string): Key | undefined => (/^\d$/.test(key) ? (key as Key) : FROM[key]);

/** 計算の例。note は、選ぶ前に出す見どころ */
export interface Sample {
  v: string;
  keys: string;
  name: string;
  note: string;
}
export const SAMPLES = [
  { v: 'carry', keys: '999+1=', name: '999 + 1', note: '続けて起きる桁上がり' },
  { v: 'plain', keys: '25+38=', name: '25 + 38', note: '桁上がり 1 回' },
  { v: 'neg', keys: '5-8=', name: '5 − 8', note: '負の答え' },
  { v: 'borrow', keys: '1000-1=', name: '1000 − 1', note: '続けて起きる桁借り' },
  { v: 'mul', keys: '123*45=', name: '123 × 45', note: '足し算 6 回の掛け算' },
  { v: 'div', keys: '84/7=', name: '84 ÷ 7', note: '引けた回数が答え' },
  { v: 'third', keys: '1/3*3=', name: '1 ÷ 3 × 3', note: '切り捨てで 0.9999999' },
  { v: 'tenth', keys: '.1+.2=', name: '0.1 + 0.2', note: '誤差のない 0.3' },
  { v: 'order', keys: '2+3*4=', name: '2 + 3 × 4', note: '押した順に計算して 20' },
  { v: 'again', keys: '2+===', name: '2 + = = =', note: '同じ数の繰り返し' },
  { v: 'over', keys: '99999999+1=', name: '99999999 + 1', note: '8 桁を超えるエラー' },
  { v: 'zero', keys: '5/0=', name: '5 ÷ 0', note: '0 で割るエラー' },
] as const satisfies readonly Sample[];
