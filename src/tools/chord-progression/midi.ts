/**
 * MIDI ファイルを開く操作: ファイルを読んでコード進行を推す、パートの表（解析に使う・ミュート）、原曲かバンドかの切り替え。
 * 演奏は midi-play.ts、パートの表の描画は view.ts
 */

import { partsOf } from '@lib/music/midi-file';
import { parseSmf, SmfError } from '@lib/music/smf';
import { $ } from '@lib/ui/dom';
import { syncMidi } from './controls';
import { load, say } from './library';
import { type MidiSong, midiSong, progsOf } from './midi-play';
import { SAMPLE0, sampleSong } from './samples';
import { BPM_MAX, BPM_MIN, type Song } from './song';
import { guessChords, isPlaying, mplay, reanalyze, S } from './state';
import { draw, plistEl, posText, renderParts, reveal, srcEl } from './view';

const midiIn = $<HTMLInputElement>('#cp-midi');
plistEl.addEventListener('change', (ev) => {
  const t = ev.target as HTMLInputElement,
    id = t.closest<HTMLElement>('[data-p]')?.dataset.p;
  if (!S.M || !id || t.dataset.a !== 'use') return;
  if (t.checked) S.M.use.add(id);
  else S.M.use.delete(id);
  if (!reanalyze()) {
    S.M.use.add(id);
    t.checked = true;
    return;
  }
  renderParts();
  mplay.resync();
  /* 演奏中の位置の表示は、コマごとに書き直す */
  if (!isPlaying()) posText(S.cue);
  draw();
});
plistEl.addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest<HTMLElement>('[data-a="mute"]'),
    id = b?.closest<HTMLElement>('[data-p]')?.dataset.p;
  if (!S.M || !id) return;
  if (S.M.mute.has(id)) S.M.mute.delete(id);
  else S.M.mute.add(id);
  renderParts();
  mplay.refilter();
});
srcEl.addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest<HTMLButtonElement>('[data-v]');
  if (!b || !S.M || S.M.band === (b.dataset.v === 'band')) return;
  S.M.band = b.dataset.v === 'band';
  syncMidi();
  mplay.refilter();
});
$('#cp-midib').addEventListener('click', () => midiIn.click());
midiIn.addEventListener('change', async () => {
  const f = midiIn.files?.[0];
  midiIn.value = '';
  if (!f) return;
  let m: MidiSong;
  try {
    const smf = parseSmf(await f.arrayBuffer());
    m = midiSong(f.name.replace(/\.(midi?|rmi|kar)$/i, ''), smf, partsOf(smf));
  } catch (err) {
    /* 読めない理由（SmfError の日本語の文）も添える（ほかのページの MIDI ファイルの知らせと同じ形）。それ以外の例外の文は英語なので出さない */
    return say(
      err instanceof SmfError && err.message
        ? `${f.name} を読めませんでした。${err.message}`
        : `${f.name} を読めませんでした`,
    );
  }
  /* 打楽器だけのファイルは、解析に使うパートがないので推せない */
  const use = new Set(m.parts.filter((p) => !p.drum).map((p) => p.id)),
    found = guessChords(m, use);
  if (!found) return say('打楽器のほかに音がないので、コードを推せません');
  const st = m.smf.starts,
    first = (st[1] ?? m.smf.end) - (st[0] ?? 0),
    base = sampleSong(SAMPLE0),
    song: Song = {
      ...base,
      name: m.name,
      meter: first === 3 ? 3 : 4,
      bpm: Math.max(BPM_MIN, Math.min(BPM_MAX, Math.round(m.smf.bpm))),
      style: S.song.style,
      keys: S.song.keys,
      gtr: S.song.gtr,
      ...found,
    };
  if (load(song, { m, use, mute: new Set<string>(), band: false, prog: progsOf(m.smf) })) {
    say('');
    reveal(0);
  }
});
