import { boardDesc, Engine } from '../src/tools/piano/engine';
import { makePiano, type Piano, strikeKey } from '../src/tools/piano/model';
import { pianoTypeOf } from '../src/tools/piano/strings';

export const FS = 48000;
export const piano = (type = 'concert', unison = 1): Piano =>
  makePiano(
    {
      type: pianoTypeOf(type),
      board: { wood: 'spruce', area: pianoTypeOf(type).area, h: 9e-3, f1: pianoTypeOf(type).f1 },
      a4: 440,
      stretch: true,
      unison,
      hard: 1,
    },
    FS,
  );
export const P = piano();
export const cents = (a: number, b: number) => 1200 * Math.log2(a / b);
export const rms = (y: Float32Array, a: number, b: number) => {
  let s = 0;
  for (let i = Math.round(a * FS); i < Math.round(b * FS); i++) s += y[i] * y[i];
  return Math.sqrt(s / ((b - a) * FS));
};
/** 鍵 key を打って dur 秒ぶん鳴らす（release で鍵を離す時刻、pedal でペダル） */
export function play(key: number, v: number, dur: number, release = Infinity, pedal = false): Float32Array {
  const e = new Engine(FS);
  e.setBoard(boardDesc(P.board));
  e.setPedal(pedal);
  e.strike(strikeKey(P, { key, v, soft: false, free: () => pedal }, FS).msg);
  const y = new Float32Array(Math.round(dur * FS));
  for (let i = 0; i < y.length; i += 128) {
    if (i / FS >= release && i / FS < release + 128 / FS) e.release(key);
    e.render(y, i, Math.min(128, y.length - i));
  }
  return y;
}
