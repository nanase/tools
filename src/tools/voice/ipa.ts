/**
 * 拍ごとの国際音声記号（DOM に依存しない）。まわりの音で変わる発音は Okada (1991) の記述に合わせる。
 * plan.ts が鳴らし分けている違いだけを書く。鳴らし方を変えたら、ここも変える
 */
import type { Cons, Mora } from './kana';

const C: Record<Cons, string> = {
  '': '',
  k: 'k',
  g: 'ɡ',
  s: 's',
  S: 'ɕ',
  z: 'z',
  Z: 'ʑ',
  t: 't',
  C: 'tɕ',
  T: 'ts',
  d: 'd',
  n: 'n',
  h: 'h',
  H: 'ç',
  F: 'ɸ',
  b: 'b',
  p: 'p',
  m: 'm',
  y: 'j',
  r: 'ɾ',
  w: 'w',
};
const V: Record<string, string> = { a: 'a', i: 'i', u: 'ɯ', e: 'e', o: 'o' };
/** 「ん」の鳴らし方。次の子音と同じ所を閉じる。母音や息の音の前では閉じずに鼻へ抜き、文の終わりでは口の奥を閉じる */
export type Nasal = 'm' | 'n' | 'ɲ' | 'ŋ' | 'ɰ̃' | 'ɴ';
export function nasalOf(next: Mora | undefined): Nasal {
  if (!next || next.v === '-') return 'ɴ';
  const { c } = next;
  if (c === 'm' || c === 'b' || c === 'p') return 'm';
  if (c === 'C' || c === 'Z' || (c === 'n' && (next.pal || next.v === 'i'))) return 'ɲ';
  if (c === 't' || c === 'T' || c === 'd' || c === 'n' || c === 'z' || c === 'r') return 'n';
  if (c === 'k' || c === 'g') return 'ŋ';
  return next.v === 'N' ? 'ɴ' : 'ɰ̃';
}
/** 母音のあとの「ざ行」は、舌を付けずに鳴らす */
export const looseZ = (m: Mora, prev: Mora | undefined): boolean =>
  (m.c === 'z' || m.c === 'Z') && !!prev && 'aiueo'.includes(prev.v) && prev.v !== '-';
/** 1 拍の記号。休みは空 */
export function ipaOf(list: readonly Mora[], i: number): string {
  const m = list[i],
    prev = list[i - 1],
    next = list[i + 1];
  if (m.v === '-') return '';
  if (m.v === 'N') return nasalOf(next);
  if (m.v === 'Q')
    return next?.c && next.v !== '-' ? (next.c === 'z' || next.c === 'Z' ? 'd' : [...C[next.c]][0]) : 'ʔ';
  if (m.long) return 'ː';
  let c = C[m.c];
  if ((m.c === 'z' || m.c === 'Z') && !looseZ(m, prev)) c = `d${c}`;
  if (m.pal || m.v === 'i') c = m.c === 'n' ? 'ɲ' : 'kgbpmrtdF'.includes(m.c) && m.c ? `${c}ʲ` : c;
  return c + V[m.v] + (m.mute ? '\u0325' : '');
}
