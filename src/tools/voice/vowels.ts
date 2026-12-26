/**
 * 日本語の 5 つの母音の形と、話す人ごとの違い（DOM に依存しない）。
 * 形は、共鳴の周波数が粕谷・鈴木・城戸 (1968) の成人男性の平均に近くなるように決めた
 */
import type { Shape } from './tract';

export type Vowel = 'a' | 'i' | 'u' | 'e' | 'o';
export type Form = Omit<Shape, 'len'>;
export const VOWELS: readonly { v: Vowel; kana: string; s: Form }[] = [
  { v: 'a', kana: 'あ', s: { q1: 3.58, q2: -0.31, lip: 1.06 } },
  { v: 'i', kana: 'い', s: { q1: -6.58, q2: -2.01, lip: 1.2 } },
  { v: 'u', kana: 'う', s: { q1: -3.3, q2: -1.16, lip: 0.51 } },
  { v: 'e', kana: 'え', s: { q1: -2.49, q2: 0.12, lip: 0.86 } },
  { v: 'o', kana: 'お', s: { q1: 3.59, q2: -2.21, lip: 0.58 } },
];
export const formOf = (v: string): Form => ({ ...(VOWELS.find((x) => x.v === v) ?? VOWELS[0]).s });
export type Who = 'm' | 'f' | 'c';
/** 話す人: 声道の長さ [cm]・声の高さ [Hz]・声帯の音の形 Rd */
export const WHO: Record<Who, { name: string; len: number; f0: number; rd: number }> = {
  m: { name: '男性', len: 16.8, f0: 125, rd: 0.85 },
  f: { name: '女性', len: 14.6, f0: 230, rd: 1.1 },
  c: { name: '子ども', len: 12, f0: 300, rd: 1.1 },
};
/** 平均の共鳴 [Hz]（粕谷・鈴木・城戸 1968 の表 2） */
export const MEAN: Record<Who, Record<Vowel, [number, number, number]>> = {
  m: { i: [263, 2263, 3000], e: [475, 1738, 2400], a: [775, 1163, 2713], o: [550, 838, 2625], u: [363, 1300, 2350] },
  f: { i: [325, 2725, 3475], e: [483, 2317, 2983], a: [888, 1363, 3050], o: [483, 925, 3000], u: [375, 1675, 2688] },
  c: { i: [393, 3215, 3860], e: [659, 2468, 3574], a: [1072, 1609, 3699], o: [593, 1077, 3597], u: [428, 1537, 3323] },
};
