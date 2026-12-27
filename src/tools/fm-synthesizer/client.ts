/**
 * FMシンセサイザのページのエントリポイント: パートの一覧（鍵盤・波形・アルゴリズム・エンベロープ・音量）とサイドバー（音色の編集）、
 * 同梱の曲と MIDI ファイルの演奏、MIDI 機器の入力。音は lib/acoustics/fm の audio.ts → worklet.ts（engine.ts の Synth）で鳴らす。
 * 音色の表・パートの表・共有する状態をここで持ち、パートの行（parts.ts）・一覧の図（view.ts）・サイドバー（side.ts）・
 * 演奏（play.ts）・MIDI（midi.ts）へ渡してつなぐ。マスターの行（音量・残響・コンプレッサー）もここで受ける
 */

import { SynthAudio } from '@lib/acoustics/fm/audio';
import { type Tone, VOL0 } from '@lib/acoustics/fm/engine';
import { DRUM_DEFAULT, DRUM_TONES, GM_TONES } from '@lib/acoustics/fm/tones';
import { reverbSpec, roomOf } from '@lib/audio/reverb';
import { autoPause } from '@lib/music/auto-pause';
import { DRUM_HI, DRUM_LO } from '@lib/music/gm';
import { outVol, type PlayKey } from '@lib/music/play-params';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $ } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { forget, store, stored } from '@lib/ui/store';
import { storedString } from '@lib/ui/stored';
import { onThemeChange } from '@lib/ui/theme';
import { initMidiIn, initSongFile } from './midi';
import { initParts, type Part, type State } from './parts';
import { initHand, initPlay } from './play';
import { initSide } from './side';
import { initView } from './view';

initToolPage();

const audio = new SynthAudio();
const minus = (s: string) => s.replace(/^-/, '−');

/* ---------- 音色の表（直した音色はブラウザに保存する） ---------- */
/** 保存した音色を読む（形が違えば捨てる） */
function loaded(k: string, def: Tone): Tone {
  const v = stored(k) as Tone | undefined;
  const ok =
    !!v &&
    typeof v === 'object' &&
    Number.isInteger(v.alg) &&
    v.alg >= 0 &&
    v.alg <= 7 &&
    Number.isInteger(v.fb) &&
    Array.isArray(v.ops) &&
    v.ops.length === 4 &&
    v.ops.every((o) =>
      ['r', 'i', 'l', 'ar', 'dr', 'sl', 'rr', 'vs', 'ks'].every((f) => Number.isFinite((o as never)[f])),
    ) &&
    !!v.lfo &&
    ['rate', 'vib', 'trem', 'delay'].every((f) => Number.isFinite((v.lfo as never)[f])) &&
    Number.isFinite(v.gain);
  if (!ok) {
    if (v !== undefined) forget(k);
    return def;
  }
  return { ...v, key: def.key };
}
const gm: Tone[] = GM_TONES.map((t, p) => loaded(`gm${p}`, t));
const drums = new Map<number, Tone>();
for (let n = DRUM_LO; n <= DRUM_HI; n++) drums.set(n, loaded(`dr${n}`, DRUM_TONES[n] ?? DRUM_DEFAULT));
for (const [p, t] of gm.entries()) if (t !== GM_TONES[p]) audio.gm(p, t);
for (const [n, t] of drums) if (t !== DRUM_TONES[n]) audio.drum(n, t);
const drumTone = (n: number) => drums.get(n) ?? DRUM_DEFAULT;

/* ---------- パートと、各ファイルで共有する状態 ---------- */
const parts = new Map<number, Part>();
const rowsEl = $('#rows');
const st: State = { sel: 0, shift: 0, editNote: 36, sideDirty: true };

/* ---------- 一覧の図・行の操作・パートの行・サイドバー ---------- */
const { vOn, vOff, vCc, vBend, vAll, wake, drawWave } = initView({
  audio,
  parts,
  st,
  gm,
  drumTone,
  playing: () => playing(),
  sideOpen: (g) => sideOpen(g),
  drawSideEnv: (t) => drawSideEnv(t),
  drawSideWave: (t, grid) => drawSideWave(t, grid),
  sideWork: (t) => sideWork(t),
});
const { bindPlay, bindCtl } = initHand({ audio, st, vOn, vOff, vCc, vBend });
const { sendPart, ensure, setRows, setProg } = initParts({
  audio,
  parts,
  rowsEl,
  st,
  select: (ch) => select(ch),
  side: () => side(),
  bindPlay,
  bindCtl,
});
const { side, select, sideOpen, drawSideEnv, drawSideWave, sideWork } = initSide({
  audio,
  parts,
  st,
  gm,
  drums,
  drumTone,
  wake,
  sendPart,
  setProg,
  drawWave,
});

/* ---------- 曲 ---------- */
const songSel = $<HTMLSelectElement>('#song');
const { loadSong } = initSongFile({
  songSel,
  stopSong: () => stopSong(),
  stopped: (end) => transport.stopped(end),
  showSong: () => showSong(),
});
const { transport, stopSong, showSong, tick, playing } = initPlay({
  audio,
  parts,
  st,
  songSel,
  loadSong,
  setRows,
  setProg,
  vOn,
  vOff,
  vCc,
  vBend,
  vAll,
  wake,
});

/* ---------- マスター（一覧の最後の行）: 音量は「演奏」パネルの音量と同じ値 ---------- */
const msVol = $<HTMLInputElement>('#ms-vol');
function showVol(db: number): void {
  msVol.value = String(db);
  $('#ms-vol-v').textContent = `${minus(String(db))} dB`;
}
const volG = new ParamGroup<PlayKey>([outVol(VOL0)], (v) => {
  audio.vol(v.vol);
  showVol(v.vol);
});
msVol.addEventListener('input', () => volG.set('vol', Number(msVol.value)));
/** 残響の部屋（聴く位置は部屋の既定。残響音の大きさはパートのセンド量で決める）。保存は「演奏」パネルの行だったときと同じ名前 */
{
  const KEY = 'c:p-room',
    el = $<HTMLSelectElement>('#ms-room'),
    def = el.value,
    sv = storedString(KEY),
    roomTo = () => audio.room(reverbSpec(roomOf(el.value), roomOf(el.value).r));
  if (sv !== undefined && [...el.options].some((o) => o.value === sv)) el.value = sv;
  roomTo();
  el.addEventListener('change', () => {
    if (el.value === def) forget(KEY);
    else store(KEY, el.value);
    roomTo();
  });
}
const compTo = (v: string) => audio.compress(v === 'on');
compTo(new Choice<string>($('#p-comp'), compTo).value);
/* すべてのチャンネルの音をすぐ止める（曲の演奏は続ける） */
$('#panicBtn').addEventListener('click', () => {
  audio.panic();
  vAll();
});
autoPause(audio, { pause: () => transport.pause(), hidden: tick });
songSel.addEventListener('change', (e) => {
  /* 選んだ曲を先頭から弾く（利用者が選んだときだけ）。音は押した操作の中で動かす */
  if (e.isTrusted) void audio.ready();
  stopSong();
  transport.stopped(true);
  void showSong();
  if (e.isTrusted) transport.playNew();
});

/* ---------- MIDI 機器 ---------- */
initMidiIn({ audio, st, ensure, setProg, vOn, vOff, vCc, vBend });

/* ---------- 起動 ---------- */
new ResizeObserver(() => {
  for (const p of parts.values()) p.row.dirty = true;
  wake();
}).observe(rowsEl);
/* 配色を替えたら全部の行を描き直す（鳴っていない行は描き直さないので、前の配色の鍵盤の色が残る） */
const recolor = () => {
  for (const p of parts.values()) {
    p.row.dirty = true;
    p.row.algDrawn = '';
  }
  st.sideDirty = true;
  wake();
};
onThemeChange(recolor);
/* 閉じていた「音色」パネルやグループを開くと、大きさ 0 で描いたキャンバスが広がって白くなるので描き直す */
const sideRo = new ResizeObserver(() => {
  st.sideDirty = true;
  wake();
});
for (const id of ['#s-wave', '#s-env']) sideRo.observe($(id));
void showSong();
