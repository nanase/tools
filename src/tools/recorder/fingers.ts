/**
 * 運指（DOM に依存しない）。バロック式はヤマハの運指表による。ジャーマン式はファとファ♯だけが違う。
 * 文字列は 0〜7 の順に ●（x）・○（o）・半開き（h）。0 は左手の親指、6 と 7 の h は二つ穴の片方だけをふさぐ
 */
import type { Open } from './bore';
export type Sys = 'b' | 'g';
/** MIDI の番号 → 運指（鳴る音。楽譜は 1 オクターブ下に書く） */
export const BAROQUE: Record<number, string> = {
  72: 'xxxxxxxx',
  73: 'xxxxxxxh',
  74: 'xxxxxxxo',
  75: 'xxxxxxho',
  76: 'xxxxxxoo',
  77: 'xxxxxoxx',
  78: 'xxxxoxxo',
  79: 'xxxxoooo',
  80: 'xxxoxxho',
  81: 'xxxooooo',
  82: 'xxoxxooo',
  83: 'xxoooooo',
  84: 'xoxooooo',
  85: 'oxxooooo',
  86: 'ooxooooo',
  87: 'ooxxxxxo',
  88: 'hxxxxxoo',
  89: 'hxxxxoxo',
  90: 'hxxxoxoo',
  91: 'hxxxoooo',
  92: 'hxxoxooo',
  93: 'hxxooooo',
  94: 'hxxoxxxo',
  95: 'hxxoxxoo',
  96: 'hxooxxoo',
};
export const GERMAN: Record<number, string> = {
  ...BAROQUE,
  77: 'xxxxxooo',
  78: 'xxxxoxxx',
  89: 'hxxxxooo',
  90: 'hxxxoxox',
};
export const table = (s: Sys) => (s === 'b' ? BAROQUE : GERMAN);
/** 親指の半開きの開き具合、二つ穴の片方を開けたときの開き具合 */
export const HALF = [0.2, 0, 0, 0, 0, 0, 0.07, 0.09];
export function open(s: string): Open {
  return [...s].map((c, i) => (c === 'x' ? 0 : c === 'o' ? 1 : HALF[i]));
}
