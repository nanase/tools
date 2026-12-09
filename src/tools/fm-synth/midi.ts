/**
 * FM 音源のページの MIDI 機器の入力。
 * 鍵盤の音と同じく、押している間だけエンベロープを掛けて鳴らす（和音も弾ける。曲とあわせて同時に 32 音まで）。
 * ベロシティで鳴らし、ペダルは使わない。図と計算結果は、最後に押した音の高さにする
 */

import { MidiBox } from '@lib/music/midi';
import { noteHz } from '@lib/music/note';
import { perfNow } from '@lib/num/clock';
import { $$ } from '@lib/ui/dom';
import type { FmAudio } from './audio';
import { noteName } from './params';

const nowS = () => perfNow() / 1000;
/** MIDI の音の id（曲の音の id は 0 以上） */
const midiId = (n: number) => -1 - n;

/** MIDI の入力が使う状態と動き（client.ts・play.ts の持つもの） */
export interface MidiCtx {
  audio: FmAudio;
  /** 押している鍵 → 鳴らした高さ（トランスポーズ後） */
  midiHeld: Map<number, number>;
  /** 鍵盤に鳴っている印を付ける・外す */
  light: (n: number, on: boolean) => void;
  /** 図と計算結果の音の高さを選ぶ */
  pick: (n: number) => void;
  /** トランスポーズした高さ（0〜127） */
  shifted: (n: number) => number;
  /** 結線図を動かし始める */
  kick: () => void;
}

export function initMidi(ctx: MidiCtx): void {
  const { audio, midiHeld, light, pick, shifted, kick } = ctx;
  let midiPick = -1;
  /* 受けたチャンネルの LED: 音が来ると短い間だけ光る */
  const leds = $$<HTMLElement>('#m-chs span');
  const ledT = new Float64Array(16);
  function led(ch: number): void {
    ledT[ch] = nowS();
    leds[ch]?.classList.add('on');
    setTimeout(() => {
      if (nowS() - ledT[ch] >= 0.11) leds[ch]?.classList.remove('on');
    }, 120);
  }
  function midiOn(n: number, vel: number, ch: number): void {
    led(ch - 1);
    midiBox.show(noteName(n), vel, '');
    if (midiHeld.has(n)) return;
    const m = shifted(n);
    midiHeld.set(n, m);
    light(m, true);
    const play = () => {
      if (midiHeld.get(n) !== m) return;
      audio.on(midiId(n), noteHz(m), 0, vel / 127);
      kick();
    };
    if (audio.now() !== null) play();
    else void audio.ready().then((ok) => ok && play());
    /* 図は 1 フレームに 1 回だけ描き直す（和音で続けて押したとき） */
    if (midiPick < 0)
      requestAnimationFrame(() => {
        pick(midiPick);
        midiPick = -1;
      });
    midiPick = m;
  }
  function midiOff(n: number, ch: number): void {
    led(ch - 1);
    const m = midiHeld.get(n);
    if (m === undefined) return;
    midiHeld.delete(n);
    light(m, false);
    audio.off(midiId(n), 0);
  }
  const midiBox = new MidiBox(
    { on: midiOn, off: midiOff },
    {
      ready: () => {
        audio.midi = true;
        return audio.ready();
      },
      stopped: () => {
        audio.midi = false;
        audio.idle();
      },
    },
  );
}
