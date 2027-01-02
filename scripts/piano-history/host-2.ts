/** v5 から（計算した響板）の、主スレッド側の窓口。@v は当時のソース。書き出す名前は voice.ts の Host に合わせる */

// biome-ignore-all assist/source/organizeImports: 並びを変えると、作り直した JS の変数名が public/piano-history/ と変わる
// biome-ignore-all lint/suspicious/noExplicitAny: 型の書き方でも変数名が変わる
import { parseBoard } from '@v/board-data';
import { NO_DAMPER } from '@v/model';
import { pianoTypeOf } from '@v/strings';
import * as strings from '@v/strings';
import { UNI, VEL } from '@v/params';
import { PIECES, playEvents, TempoMap, tempoOf } from '@v/score';
import { reverbSpec, roomOf } from '@v/reverb';
import * as velocity from '@v/velocity';

export { NO_DAMPER, TempoMap };
export const WAIT = (strings as any).DAMPER_WAIT ?? 0;
export const room = (v: string, dist: number) => ({ type: 'room', r: reverbSpec(roomOf(v), dist) });
export const piano = (type: string, fs: number, bin: ArrayBuffer) => ({
  node: [],
  synth: [
    {
      type: 'spec',
      spec: { type: pianoTypeOf(type), a4: 440, stretch: true, unison: UNI.v, hard: 1, board: undefined },
      board: parseBoard(bin),
      fs,
    },
  ],
});
/** 曲の打鍵・離鍵・ペダルと、テンポの変化。当時なかった曲は null */
export const song = (id: string, d: any) => {
  // @ts-expect-error 当時の曲の型は、ここでは分からない（型を書くと変数名が変わる）
  const pc = PIECES.find((p) => p.v === id);
  return pc ? { ev: playEvents(pc, d.notes, VEL.v, 'auto', d.pedal), tempo: tempoOf(pc, d) } : null;
};
/** MIDI 機器のベロシティ → ハンマーの速さ [m/s] */
export const midi = (vel: number): number =>
  'hammerSpeed' in velocity
    ? (velocity as any).hammerSpeed(vel)
    : 0.3 * (7 / 0.3) ** ((Math.min(127, Math.max(1, vel)) - 1) / 126);
