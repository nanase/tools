/**
 * ギターのページの MIDI 機器の入力: 押した音を、押さえるフレットがいちばん低くなる空いた弦で弾く。
 * ベロシティははじく強さ、離すとその弦を押さえて止める
 */

import type { BodyDesc } from '@lib/acoustics/guitar/engine';
import type { Guitar } from '@lib/acoustics/guitar/model';
import { tuningOf } from '@lib/acoustics/guitar/strings';
import { logMap, MidiBox, touchOf } from '@lib/music/midi';
import { noteName } from '@lib/music/note';
import type { Choice } from '@lib/ui/choice';
import type { GuitarAudio } from './audio';

/** MIDI の入力が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface MidiCtx {
  /** モデル（設定を変えるたびに作り直す） */
  M: { readonly G: Guitar; readonly BD: BodyDesc };
  audio: GuitarAudio;
  tun: Choice<string>;
  pluck: (si: number, fret: number | null, gain?: number) => void;
  lift: (si: number, f: number, mute: boolean) => void;
}

export function createMidi(c: MidiCtx): void {
  const { M, audio, tun, pluck, lift } = c;

  /*
   * 押した音を、押さえるフレットがいちばん低くなる空いた弦で弾く（同時に押した音は別の弦へ）。
   * 空いた弦がなければ、その音を弾ける弦のうち最も前に押した音の弦を使い回す。
   * ベロシティははじく強さ、離すとその弦を押さえて止める
   */
  /** MIDI の音 → 弾いている弦とフレット。弦ごとに、弾いている MIDI の音と押した順 */
  const midiOn = new Map<number, { si: number; f: number }>();
  const strOwner: (number | null)[] = [null, null, null, null, null, null];
  const strAge = [0, 0, 0, 0, 0, 0];
  let midiAge = 0;
  /** 音 n を弾く弦とフレット（弾ける弦がなければ null） */
  function midiSpot(n: number): { si: number; f: number } | null {
    const open = tuningOf(tun.value).notes,
      cand: { si: number; f: number }[] = [];
    for (let si = 0; si < 6; si++) {
      const f = n - open[si];
      if (f >= 0 && f <= M.G.frets) cand.push({ si, f });
    }
    if (!cand.length) return null;
    const free = cand.filter((c) => strOwner[c.si] === null);
    if (free.length) return free.reduce((a, b) => (b.f < a.f ? b : a));
    return cand.reduce((a, b) => (strAge[b.si] < strAge[a.si] ? b : a));
  }
  const midiBox = new MidiBox(
    {
      on: (n, vel) => {
        const sp = midiSpot(n);
        midiBox.show(noteName(n), vel, sp ? `${sp.si + 1} 弦 ${sp.f ? `${sp.f} フレット` : '開放'}` : '');
        if (!sp) return;
        const old = midiOn.get(n);
        if (old && strOwner[old.si] === n) strOwner[old.si] = null;
        const prev = strOwner[sp.si];
        if (prev !== null) midiOn.delete(prev);
        strOwner[sp.si] = n;
        strAge[sp.si] = ++midiAge;
        midiOn.set(n, sp);
        void pluck(sp.si, sp.f, logMap(touchOf(vel, 'std'), 0.3, 3));
      },
      off: (n) => {
        const sp = midiOn.get(n);
        if (!sp) return;
        midiOn.delete(n);
        if (strOwner[sp.si] !== n) return;
        strOwner[sp.si] = null;
        lift(sp.si, sp.f, true);
      },
    },
    { ready: () => audio.ready() },
  );
}
