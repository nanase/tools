/**
 * MIDI ファイルを開く操作: ファイルを読んでコード進行を推す、パートの表（解析に使う・ミュート）、原曲かバンドかの切り替え。
 * 演奏は midi-play.ts、パートの表の描画は view.ts
 */

import { partsOf } from '@lib/music/midi-file';
import { parseSmf } from '@lib/music/smf';
import { $ } from '@lib/ui/dom';
import { syncMidi } from './controls';
import { load, say } from './library';
import { type MidiSong, midiSong, progsOf } from './midi-play';
import { SAMPLE0, sampleSong } from './samples';
import { BPM_MAX, BPM_MIN, type Song } from './song';
import { mplay, reanalyze, recompute, S } from './state';
import { draw, plistEl, renderParts, reveal, srcEl } from './view';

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
  if (S.cue >= S.entries.length) S.cue = 0;
  renderParts();
  /* バンドのときは、バンドが代わりに弾くパートも変わる */
  mplay.refilter();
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
  } catch {
    return say(`${f.name} は読み込めません`);
  }
  const use = new Set(m.parts.filter((p) => !p.drum).map((p) => p.id));
  if (!use.size) return say('打楽器のほかに音がないので、コードを推せません');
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
      chords: [],
    },
    prev = S.song;
  S.song = song;
  const midi = { m, use, mute: new Set<string>(), band: false, prog: progsOf(m.smf) };
  S.M = midi;
  const ok = reanalyze();
  S.song = prev;
  S.M = null;
  recompute();
  if (!ok) return say('打楽器のほかに音がないので、コードを推せません');
  if (load(song, midi)) {
    say('');
    reveal(0);
  }
});
