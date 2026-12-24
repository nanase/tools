/** 機械ごとの穴の数・回転数。値の出どころは SOURCES.md */
import type { Kind, Setup, Voice } from './core';

export interface Tone extends Voice {
  name: string;
  /** 回転数を共にする筒の組 */
  g: 0 | 1;
}
/** 2 つ目の軸は 2/3 の速さで回り、穴の数だけでは作れない「ファ」と「ラ」を受け持つ */
const R = 2 / 3;
export const TONES: readonly Tone[] = [
  { name: 'ソ', n: 6, r: 1, g: 0 },
  { name: 'ラ', n: 10, r: R, g: 1 },
  { name: 'ド', n: 8, r: 1, g: 0 },
  { name: 'レ', n: 9, r: 1, g: 0 },
  { name: 'ミ', n: 10, r: 1, g: 0 },
  { name: 'ファ', n: 16, r: R, g: 1 },
  { name: 'ソ', n: 12, r: 1, g: 0 },
  { name: 'ラ', n: 20, r: R, g: 1 },
  { name: 'シ', n: 15, r: 1, g: 0 },
  { name: 'ド', n: 16, r: 1, g: 0 },
  { name: 'レ', n: 18, r: 1, g: 0 },
  { name: 'ミ', n: 30, r: R, g: 1 },
];
/** 標準の回転数 [回/秒]。ダイアフォンは往復の数 */
export const RPS: Record<Kind, number> = { music: 55, hand: 55, rotor: 20, piston: 250 };
/** 1 つだけ鳴らす機械の穴の数 */
export const HOLES: Record<Exclude<Kind, 'music'>, number> = { hand: 10, rotor: 10, piston: 1 };
/** 手回しサイレンのハンドル 1 回転で筒が回る数 */
export const GEAR = 50;
/** 図に描く穴の幅の割合 */
export const WIDTH = 0.45;

/** 穴の幅の割合。霧笛は細い溝にした */
export const widthOf = (k: Kind): number => (k === 'rotor' ? 0.34 : k === 'piston' ? 0.3 : WIDTH);

export function setup(kind: Kind, voices: readonly Voice[]): Setup {
  const base = { kind, voices, a: WIDTH, b: WIDTH, pow: 0.5, ref: 55, hiss: 0.22, gain: 0.2 };
  if (kind === 'hand') return { ...base, pow: 1.5, hiss: 0.35, gain: 0.3 };
  /* 霧笛は、別に作った圧縮空気を送る。変化が急なので倍音が多い */
  if (kind === 'rotor') return { ...base, a: 0.34, b: 0.34, pow: 0, hiss: 0.5, gain: 0.2 };
  if (kind === 'piston') return { ...base, a: 0.3, b: 0.3, pow: 0, hiss: 0.7, gain: 0.2 };
  return base;
}
