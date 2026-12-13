/**
 * エレキギターのページの MIDI 機器の入力: 押した音を、押さえるフレットがいちばん低くなる空いた弦で弾く。
 * ベロシティははじく強さ、離すと弦を消音する。ダンパーペダル（CC 64）は離した弦の消音を遅らせ、
 * モジュレーション（CC 1）とピッチベンドはビブラートと音程の変化にする
 */

import { MidiBox, touchOf } from '@lib/music/midi';
import { noteName } from '@lib/music/note';
import type { EgAudio } from './audio';
import { FRETS, TUNING } from './strings';

/** MIDI の入力が使う音の出口と、ほかの部分の操作（client.ts が渡す） */
export interface MidiCtx {
  audio: EgAudio;
  pluck: (si: number, fr: number, amp?: number) => Promise<void>;
  mute: (si: number) => void;
}

export function createMidi(c: MidiCtx): void {
  const { audio, pluck, mute } = c;

  /** 開放弦の MIDI の番号（1 弦から） */
  const OPEN = TUNING.map((f) => Math.round(69 + 12 * Math.log2(f / 440)));
  /** 押している音: 音 → 弦とフレット、押した順 */
  const held = new Map<number, { si: number; fr: number; t: number }>();
  let sustain = false;
  const sustained = new Set<number>();
  let heldT = 0,
    wheelBend = 0,
    wheelVib = 0;
  /** 押した音を、押さえるフレットがいちばん低くなる空いた弦で弾く。空いた弦がなければ、最も前に押した音の弦を使う */
  function stringFor(note: number): { si: number; fr: number } | null {
    const can = OPEN.map((o, si) => ({ si, fr: note - o })).filter((c) => c.fr >= 0 && c.fr <= FRETS);
    if (!can.length) return null;
    const used = new Map([...held.values()].map((h) => [h.si, h.t])),
      free = can.filter((c) => !used.has(c.si));
    if (free.length) return free.reduce((a, b) => (b.fr < a.fr ? b : a));
    return can.reduce((a, b) => ((used.get(b.si) ?? 0) < (used.get(a.si) ?? 0) ? b : a));
  }
  /** ペダルで鳴らし続けていた弦を消音する */
  function releaseSustained(): void {
    for (const n of sustained) {
      const h = held.get(n);
      if (h) mute(h.si);
      held.delete(n);
    }
    sustained.clear();
  }
  const midiBox = new MidiBox(
    {
      on(note, vel) {
        /* 押している音を押し直したら、同じ弦を弾き直す（別の弦で鳴らすと、前の弦を消音する手がかりがなくなる） */
        const at = held.get(note) ?? stringFor(note),
          name = noteName(note);
        if (!at) {
          midiBox.show(name, vel, '弦の範囲外');
          return;
        }
        for (const [n, h] of held) if (h.si === at.si) held.delete(n);
        held.set(note, { ...at, t: ++heldT });
        sustained.delete(note);
        midiBox.show(name, vel, `${at.si + 1} 弦 ${at.fr} フレット`);
        void pluck(at.si, at.fr, 0.25 + 0.85 * touchOf(vel, 'std'));
      },
      off(note) {
        const h = held.get(note);
        if (!h) return;
        if (sustain) {
          sustained.add(note);
          return;
        }
        held.delete(note);
        mute(h.si);
      },
      cc(num, v) {
        if (num === 64) {
          sustain = v >= 64;
          if (!sustain) releaseSustained();
        } else if (num === 1) {
          wheelVib = (v / 127) * 0.5;
          audio.post({ t: 'wheel', bend: wheelBend, vib: wheelVib });
        }
      },
      bend(v) {
        wheelBend = 2 * v;
        audio.post({ t: 'wheel', bend: wheelBend, vib: wheelVib });
      },
    },
    {
      ready: () => audio.ready(),
      stopped: () => {
        /* 止めると押している鍵を離すので、ペダルで鳴らし続けていた弦がここに残る */
        releaseSustained();
        held.clear();
        sustain = false;
        wheelBend = wheelVib = 0;
        audio.post({ t: 'wheel', bend: 0, vib: 0 });
      },
    },
  );
}
