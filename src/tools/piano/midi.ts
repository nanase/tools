/**
 * ピアノのページの MIDI 機器の入力: 鍵を打つ・離す、ダンパーペダル（CC 64）とソフトペダル（CC 67）。
 * MIDI のペダルを受けたら、画面のペダルの設定より MIDI に従う
 */

import type { PianoAudio } from '@lib/acoustics/piano/audio';
import { KEY_HI, KEY_LO } from '@lib/acoustics/piano/strings';
import { logMap, MidiBox, pedalOn, type Touch, touchOf } from '@lib/music/midi';
import { noteName } from '@lib/music/note';
import type { Choice } from '@lib/ui/choice';
import { $ } from '@lib/ui/dom';
import type { Keys } from './keys';
import { VEL } from './params';

/** MIDI の入力が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface MidiCtx {
  choice: <V extends string>(k: string, fn: (v: V) => void) => Choice<V>;
  ped: Choice<'auto' | 'on' | 'off'>;
  soft: Choice<'off' | 'on'>;
  V: { readonly vel: number };
  qv: (v: number) => number;
  audio: PianoAudio;
  keys: Keys;
  press: (k: number, vel?: number) => void;
  lift: (k: number, midi?: boolean) => void;
  syncPedal: () => void;
  /** 曲の演奏中か */
  playing: () => boolean;
}

export function createMidi(c: MidiCtx) {
  const { choice, ped, soft, V, qv, audio, keys, press, lift, syncPedal, playing } = c;

  /** MIDI から受けたダンパーペダル・ソフトペダル（受けるまでは null で、画面の設定に従う） */
  let midiPed: boolean | null = null,
    midiSoft: boolean | null = null;
  /** 鍵盤で弾くときのペダル（MIDI のペダルを受けたら、そちらに従う） */
  const livePedal = () => midiPed ?? ped.value === 'on';
  /** ソフトペダル（MIDI のペダルを受けたら、そちらに従う） */
  function softOn(): boolean {
    return midiSoft ?? soft.value === 'on';
  }

  const mv = choice<'key' | 'fix'>('mv', () => syncTouch());
  const mt = choice<Touch>('mt', () => {});
  const PED_NOTE = 'MIDI のペダルに従います';
  function syncTouch(): void {
    mt.setOff(mv.value === 'fix', '固定では使いません');
  }
  syncTouch();
  /** MIDI のベロシティ（1〜127）からハンマーの速さ [m/s] */
  const hammerOf = (vel: number) => (mv.value === 'fix' ? V.vel : logMap(touchOf(vel, mt.value), VEL.min, VEL.max));
  /** MIDI のダンパーペダル: 曲の演奏中は曲のペダルより優先して、すぐ踏みかえる */
  function midiPedal(on: boolean): void {
    if (midiPed === null) ped.setOff(true, PED_NOTE);
    midiPed = on;
    if (playing()) {
      audio.pedal(on);
      keys.setPedal(on);
      $('#pedLed').classList.toggle('on', on);
    } else syncPedal();
    midiBox.pedals(midiPed, midiSoft);
  }
  const midiBox = new MidiBox(
    {
      on: (n, vel) => {
        if (n < KEY_LO || n > KEY_HI) return;
        const v = hammerOf(vel);
        midiBox.show(noteName(n), vel, `${qv(v).toFixed(2)} m/s`);
        void press(n, v);
      },
      off: (n) => lift(n, true),
      cc: (num, v) => {
        if (num === 64) midiPedal(pedalOn(v));
        else if (num === 67) {
          if (midiSoft === null) soft.setOff(true, PED_NOTE);
          midiSoft = pedalOn(v);
          midiBox.pedals(midiPed, midiSoft);
        }
      },
    },
    {
      ready: () => audio.ready(),
      stopped: () => {
        midiPed = null;
        midiSoft = null;
        ped.setOff(false);
        soft.setOff(false);
        syncPedal();
      },
    },
  );

  return { livePedal, softOn };
}
