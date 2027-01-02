/** v1〜v4（乱数で決めた響板）の、主スレッド側の窓口。@v は当時のソース。書き出す名前は voice.ts の Host に合わせる */

// biome-ignore-all assist/source/organizeImports: 並びを変えると、作り直した JS の変数名が public/piano-history/ と変わる
// biome-ignore-all lint/suspicious/noExplicitAny: 型の書き方でも変数名が変わる
import { boardDesc } from '@v/engine';
import { makePiano, NO_DAMPER } from '@v/model';
import { pianoTypeOf } from '@v/strings';
import { THICK, UNI } from '@v/params';
import { PIECES, playEvents, TempoMap } from '@v/score';
import * as score from '@v/score';
import { reverbSpec, roomOf } from '@v/reverb';
import * as bass from '@v/bass';

/** 曲の音の平均の速さ [m/s]。当時の「打鍵」の初期値 */
const V = { vel: 2.5 };
export { NO_DAMPER, TempoMap };
export const WAIT = 0;
const specOf = (type: string) => {
  const t = pianoTypeOf(type);
  return {
    type: t,
    board: { wood: 'spruce', area: t.area, h: THICK.v / 1000, f1: t.f1 },
    a4: 440,
    stretch: true,
    unison: UNI.v,
    hard: 1,
  };
};
export const room = (v: string, dist: number) => {
  const r = reverbSpec(roomOf(v), dist);
  return { type: 'room', r: 'roomLow' in bass ? { ...r, low: (bass as any).roomLow(r) } : r };
};
export const piano = (type: string, fs: number) => {
  const spec = specOf(type);
  return {
    node: [{ type: 'board', d: boardDesc(makePiano(spec as never, fs).board) }],
    synth: [{ type: 'spec', spec, fs }],
  };
};
/** 曲の打鍵・離鍵・ペダルと、テンポの変化。当時なかった曲は null */
export const song = (id: string, d: { notes: never[]; tempo: never[]; pedal?: never[] }) => {
  // @ts-expect-error 当時の曲の型は、ここでは分からない（型を書くと変数名が変わる）
  const pc = PIECES.find((p) => p.v === id) as any;
  if (!pc) return null;
  return {
    ev: (playEvents as any)(pc, d.notes, V.vel, 'auto', d.pedal),
    tempo: 'tempoOf' in score ? (score as any).tempoOf(pc, d) : pc.tempoMap,
  };
};
/** MIDI 機器のベロシティ → ハンマーの速さ [m/s]（0.3〜7 m/s に対数で割り当てる） */
export const midi = (vel: number) => 0.3 * (7 / 0.3) ** ((Math.min(127, Math.max(1, vel)) - 1) / 126);
