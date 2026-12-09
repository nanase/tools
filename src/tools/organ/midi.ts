/**
 * オルガンのページの MIDI 機器の入力: 選んだ鍵盤に入れる（ベロシティは使わない）。
 * 押している間に鍵盤を選び直しても、押した鍵盤で離す
 */

import { MidiBox } from '@lib/music/midi';
import { noteName } from '@lib/music/note';
import type { Choice } from '@lib/ui/choice';
import type { OrganAudio } from './audio';
import type { Div } from './score';
import { divOf } from './stops';

/** MIDI の入力が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface MidiCtx {
  choice: <V extends string>(k: string, fn: (v: V) => void) => Choice<V>;
  audio: OrganAudio;
  press: (d: Div, k: number) => void;
  lift: (d: Div, k: number) => void;
}

export function createMidi(c: MidiCtx): void {
  const { choice, audio, press, lift } = c;

  /* 選んだ鍵盤に入れる（ベロシティは使わない）。押している間に鍵盤を選び直しても、押した鍵盤で離す */
  const md = choice<Div>('md', () => {});
  const midiDiv = new Map<number, Div>();
  const midiBox = new MidiBox(
    {
      on: (n, vel) => {
        const d = md.value,
          dv = divOf(d);
        midiBox.show(noteName(n), vel, '');
        if (n < dv.lo || n > dv.hi || midiDiv.has(n)) return;
        midiDiv.set(n, d);
        void press(d, n);
      },
      off: (n) => {
        const d = midiDiv.get(n);
        if (!d) return;
        midiDiv.delete(n);
        lift(d, n);
      },
    },
    { ready: () => audio.ready() },
  );
}
