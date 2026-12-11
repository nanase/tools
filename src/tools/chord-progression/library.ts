/**
 * 曲の保存・新規・サンプル・書き出し・読み込み: 曲を入れ替える load と、保存した進行の一覧
 */

import { epochNow } from '@lib/num/clock';
import { $, esc } from '@lib/ui/dom';
import { syncControls, syncMidi } from './controls';
import { play, stopPreview, syncPlay } from './play';
import { popOpen, songBtn, songPop } from './pops';
import { SAMPLE0, sampleSong } from './samples';
import { fromFile, type Song, toFile } from './song';
import { mplay, player, recompute, redo, S, saveCurrent, setCue, undo } from './state';
import { draw, showEd } from './view';

const SAVE_KEY = 'chord-progression:saved2';
const nameIn = $<HTMLInputElement>('#cp-name'),
  msg = $('#cp-msg');
function readSaved(): { name: string; at: number; file: unknown }[] {
  try {
    const v = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => x && typeof x.name === 'string') : [];
  } catch {
    return [];
  }
}
function writeSaved(list: { name: string; at: number; file: unknown }[]): boolean {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}
export function say(s: string): void {
  msg.textContent = s;
  msg.style.visibility = s ? 'visible' : 'hidden';
}
export function renderSaved(): void {
  const list = readSaved();
  $('#cp-saved').innerHTML = list.length
    ? list
        .map(
          (x, j) =>
            `<li><button type="button" class="cp-sv" data-open="${j}">${esc(x.name)}</button><button type="button" class="cp-sx" data-rm="${j}" aria-label="${esc(`「${x.name}」を削除`)}" title="削除">×</button></li>`,
        )
        .join('')
    : '<li class="cp-none">まだ保存した進行はありません</li>';
}
function syncSongBtn(): void {
  $('#cp-songn').textContent = S.song.name || '新しい進行';
}
/** 曲を入れ替える。変更が残っていれば確かめる */
export function load(song: Song, midi: typeof S.M = null): boolean {
  if (S.dirty && !confirm(`保存していない変更は失われます。「${song.name || '新しい進行'}」を開きますか？`))
    return false;
  player.halt(true);
  mplay.halt(true);
  stopPreview();
  S.M = midi;
  S.lit = [];
  syncMidi();
  undo.length = 0;
  redo.length = 0;
  S.song = song;
  S.sel = null;
  setCue(0);
  recompute();
  S.dirty = false;
  nameIn.value = song.name;
  syncSongBtn();
  saveCurrent();
  syncControls();
  popOpen(songBtn, songPop, false);
  syncPlay();
  draw();
  showEd();
  return true;
}
nameIn.value = S.song.name;
nameIn.addEventListener('input', () => {
  S.song.name = nameIn.value.slice(0, 60);
  S.dirty = true;
  saveCurrent();
  syncSongBtn();
});
syncSongBtn();
$('#cp-samples').addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest<HTMLElement>('[data-s]');
  if (!b || !load(sampleSong(b.dataset.s as string))) return;
  say('');
  /* 選んだサンプルを頭から弾く */
  if (ev.isTrusted) void play();
});
$('#cp-new').addEventListener('click', () => {
  const s = sampleSong(SAMPLE0);
  if (load({ ...s, name: '', chords: [] })) say('');
});
$('#cp-save').addEventListener('click', () => {
  const name = nameIn.value.trim() || '無題の進行',
    list = readSaved().filter((x) => x.name !== name);
  S.song.name = name;
  list.unshift({ name, at: epochNow(), file: toFile(S.song) });
  if (!writeSaved(list.slice(0, 50))) return say('このブラウザでは保存できません');
  nameIn.value = name;
  S.dirty = false;
  saveCurrent();
  renderSaved();
  syncSongBtn();
  say(`「${name}」を保存しました`);
});
$('#cp-saved').addEventListener('click', (ev) => {
  const t = ev.target as Element,
    o = t.closest<HTMLElement>('[data-open]'),
    r = t.closest<HTMLElement>('[data-rm]'),
    list = readSaved();
  if (o) {
    const x = list[Number(o.dataset.open)],
      f = x && fromFile(x.file);
    if (!f) return say('この保存は読み込めません');
    if (load({ ...f, name: x.name })) say('');
  } else if (r) {
    const j = Number(r.dataset.rm),
      x = list[j];
    if (!x || !confirm(`「${x.name}」を削除しますか？元に戻せません`)) return;
    list.splice(j, 1);
    writeSaved(list);
    renderSaved();
  }
});
$('#cp-export').addEventListener('click', () => {
  const name = nameIn.value.trim() || 'コード進行',
    blob = new Blob([JSON.stringify({ ...toFile(S.song), name }, null, 1)], { type: 'application/json' }),
    a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name.replace(/[\\/:*?"<>|]/g, '_')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
const fileIn = $<HTMLInputElement>('#cp-file');
$('#cp-import').addEventListener('click', () => fileIn.click());
fileIn.addEventListener('change', async () => {
  const f = fileIn.files?.[0];
  fileIn.value = '';
  if (!f) return;
  try {
    const r = fromFile(JSON.parse(await f.text()));
    if (!r) return say('このファイルを読み込めませんでした');
    if (load({ ...r, name: r.name || f.name.replace(/\.json$/i, '') })) say('');
  } catch {
    say('このファイルを読み込めませんでした');
  }
});
