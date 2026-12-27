/** 曲から、AudioWorklet へ渡すイベント（吹き始めと休み）の列を作る（DOM に依存しない） */
import { type Sys, table } from './fingers';
import type { Note, Song } from './score';
import { tone } from './tone';
import type { Ev } from './worklet';

/** 弾き始めの前に置く間 [s]。音の準備の直後の音が欠けないように */
export const LEAD = 0.05;
/** これより短い休みは、次の音まで吹き続ける [s] */
const REST = 0.02;

export interface Part {
  ev: Ev[];
  /** イベントごとの音（休みは null） */
  notes: (Note | null)[];
}
/** 拍 from から弾く列。その拍で伸ばしている音は、残りの長さで弾き直す。tempo は標準の速さに対する比 */
export function partOf(s: Song, sys: Sys, from: number, tempo: number): Part {
  const s0 = s.line.sec(from),
    at = (b: number) => LEAD + (s.line.sec(b) - s0) / tempo,
    ev: Ev[] = [],
    notes: (Note | null)[] = [];
  s.notes.forEach((x, i) => {
    const end = x.t + x.d,
      nx = s.notes[i + 1];
    if (end <= from + 1e-6) return;
    const q = tone(sys, table(sys)[x.n]);
    notes.push(x);
    ev.push({ t: at(Math.max(from, x.t)), modes: q.modes, p: q.p, f: q.f });
    if (nx && at(nx.t) - at(end) <= REST) return;
    notes.push(null);
    ev.push({ t: at(end), modes: null, p: 0, f: 0 });
  });
  return { ev, notes };
}
