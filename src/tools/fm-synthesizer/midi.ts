/**
 * FMシンセサイザのページの MIDI: 同梱の曲と手持ちの MIDI ファイルの読み込み、MIDI 機器の入力（チャンネルごとのパートか、
 * 選んでいるパートへ送る。プログラムチェンジで音色を替えるかを選べる）
 */

import type { SynthAudio } from '@lib/acoustics/fm/audio';
import { MidiBox } from '@lib/music/midi';
import { BEND, CC, OFF, ON, parseSmf } from '@lib/music/smf';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import type { Part, State } from './parts';
import { plMsg, prepare, type SongData } from './play';
import { songOf } from './songs';
import { type Notify, nowS } from './view';

/** 曲の読み込みが使う状態と動き（client.ts・play.ts の持つもの） */
export interface SongFileCtx {
  /** 曲の選択 */
  songSel: HTMLSelectElement;
  /** 演奏を止める・止めたことを演奏の欄へ知らせる・選んだ曲を読み込んで行を合わせる（play.ts） */
  stopSong: () => void;
  stopped: (end: boolean) => void;
  showSong: () => Promise<void>;
}

export function initSongFile(ctx: SongFileCtx) {
  const { songSel, stopSong, stopped, showSong } = ctx;
  const fileOpt = $<HTMLOptionElement>('#song-file');
  const cache = new Map<string, SongData>();
  let fileData: SongData | null = null;
  async function loadSong(v: string): Promise<SongData | null> {
    if (v === 'file') return fileData;
    const s = songOf(v);
    if (!s) return null;
    let d = cache.get(v);
    if (!d) {
      try {
        d = prepare(parseSmf(await s.load()));
      } catch {
        return null;
      }
      cache.set(v, d);
    }
    return d;
  }

  $('#openBtn').addEventListener('click', () => $<HTMLInputElement>('#fileIn').click());
  $<HTMLInputElement>('#fileIn').addEventListener('change', async (e) => {
    const inp = e.target as HTMLInputElement,
      f = inp.files?.[0];
    inp.value = '';
    if (!f) return;
    let d: SongData;
    try {
      d = prepare(parseSmf(await f.arrayBuffer()));
    } catch (err) {
      plMsg(
        err instanceof Error && err.message
          ? `${f.name} を読めませんでした。${err.message}`
          : `${f.name} を読めませんでした`,
      );
      return;
    }
    stopSong();
    stopped(true);
    fileData = d;
    fileOpt.hidden = false;
    fileOpt.textContent = f.name;
    songSel.value = 'file';
    await showSong();
  });

  return { loadSong };
}

/** MIDI 機器の入力が使う状態と動き（client.ts と各ファイルの持つもの） */
export interface MidiInCtx extends Notify {
  audio: SynthAudio;
  st: State;
  /** パートの行を用意する・GM の番号を替える（parts.ts） */
  ensure: (ch: number) => Part;
  setProg: (p: Part, prog: number) => void;
}

export function initMidiIn(ctx: MidiInCtx): void {
  const { audio, st, ensure, setProg, vOn, vOff, vCc, vBend } = ctx;
  const dst = new Choice<'ch' | 'sel'>($('#p-dst'));
  const pcm = new Choice<'on' | 'off'>($('#p-pcm'));
  const leds = $$<HTMLElement>('#m-chs span');
  const ledT = new Float64Array(16);
  function led(ch: number): void {
    ledT[ch] = nowS();
    leds[ch]?.classList.add('on');
    setTimeout(() => {
      if (nowS() - ledT[ch] >= 0.11) leds[ch]?.classList.remove('on');
    }, 120);
  }
  /** MIDI のチャンネル（1〜16）を鳴らすパート（0〜15）へ */
  const route = (ch: number) => (dst.value === 'sel' ? st.sel : ch - 1);
  /** 機器から押している音（離すときに、押したときのパートで離す） */
  const midiHeld = new Map<number, number>();
  function midiReady(fn: () => void): void {
    if (audio.now() !== null) fn();
    else void audio.ready().then((ok) => ok && fn());
  }
  new MidiBox(
    {
      on: (note, vel, ch) => {
        led(ch - 1);
        const part = route(ch),
          key = (ch << 7) | note;
        midiHeld.set(key, part);
        const p = ensure(part);
        midiReady(() => midiHeld.get(key) === part && audio.ev({ k: ON, ch: part, a: note, v: vel }, 0, 1));
        vOn(p.ch, note, vel / 127);
      },
      off: (note, ch) => {
        const key = (ch << 7) | note,
          part = midiHeld.get(key);
        if (part === undefined) return;
        midiHeld.delete(key);
        audio.ev({ k: OFF, ch: part, a: note, v: 0 }, 0, 1);
        vOff(part, note);
      },
      cc: (num, v, ch) => {
        led(ch - 1);
        const part = route(ch);
        audio.ev({ k: CC, ch: part, a: num, v }, 0, 1);
        vCc(part, num, v);
      },
      bend: (v, ch) => {
        const part = route(ch);
        audio.ev({ k: BEND, ch: part, a: 0, v }, 0, 1);
        vBend(part, v);
      },
      pc: (prog, ch) => {
        led(ch - 1);
        if (pcm.value === 'off') return;
        const p = ensure(route(ch));
        setProg(p, prog);
      },
    },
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
