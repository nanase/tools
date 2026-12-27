/**
 * コード進行のページの状態と音の部品: ファイルをまたいで読み書きする状態（S）、元に戻す列、バンドと MIDI ファイルの演奏、
 * 今の曲を調べる関数。画面の部品には触れず、ほかのファイルはここだけを下に読む
 */

import { SynthAudio } from '@lib/acoustics/fm/audio';
import type { FNote } from '@lib/music/midi-file';
import { initToolPage } from '@lib/page/tool-page';
import { store, stored } from '@lib/ui/store';
import { storedRecord } from '@lib/ui/stored';
import { analyze, chordsOf } from './analyze';
import { CpAudio } from './audio';
import { MEMBERS, type MemberId, Player } from './band';
import { type Lit, MidiPlay, type MidiSong } from './midi-play';
import { FM_DB } from './params';
import { SAMPLE0, sampleSong } from './samples';
import { compute, type Entry, fromFile, type Place, toFile } from './song';

/* ほかのファイルが先に動かないよう、ページの共通の動きはここで始める（どのファイルも state.ts を先に読む） */
initToolPage();

/* ---------- 状態 ---------- */
/** 開いている MIDI ファイル。use は解析に使うパート、mute はミュートしたパート、band は原曲の代わりにバンドで鳴らすか、prog はパートの GM の音色 */
interface Midi {
  m: MidiSong;
  use: Set<string>;
  mute: Set<string>;
  band: boolean;
  prog: Map<string, number>;
}
/** 地図の道の点のドラッグ（動かした先の三角形の和音に変える） */
interface NodeDrag {
  k: number;
  x0: number;
  y0: number;
  moved: boolean;
  at: Place | null;
}
/** 緊張のレールの駅のドラッグ */
interface RailDrag {
  k: number;
  x0: number;
  moved: boolean;
  slot: number;
  cx: number;
}
/**
 * ページの状態。ファイルをまたいで読み書きする値はここに置く（import した let は書き換えられないため）
 * - song から dirty までは曲と設定
 * - M 以降は開いている MIDI ファイルと、画面を描くための値
 */
export const S = {
  song: sampleSong(SAMPLE0),
  sel: null as number | null,
  /** 止まっている間に次に弾き始める和音 */
  cue: 0,
  /** MIDI ファイルで、止まっている間に小節を移した先や、推定し直す前にいた拍（和音の先頭から弾くときは null）。setCue で cue と一緒に変える */
  cueBeat: null as number | null,
  on: { drums: true, bass: true, keys: true, gtr: true, cho: true } as Record<MemberId, boolean>,
  loop: true,
  /** メトロノームを鳴らすか */
  met: false,
  dirty: false,
  /**
   * 開いている MIDI ファイル（なければ null）。開いている間の S.song は推したコード進行で、編集できず、ブラウザにも保存しない
   */
  M: null as Midi | null,
  entries: [] as Entry[],
  beats: 0,
  /** MIDI ファイルで鳴っている音 */
  lit: [] as Lit[],
  hover: null as Place | null,
  /** 鳴っている和音が鳴り始めてからの秒 */
  age: 0,
  ndrag: null as NodeDrag | null,
  rdrag: null as RailDrag | null,
  cartBeat: null as number | null,
  /** 小窓を開いているか、開いている項目（種類・長さ・転調） */
  edOpen: false,
  edTab: null as 'q' | 'b' | 'mod' | null,
};
{
  const f = fromFile(stored('song2'));
  if (f) {
    S.song = f;
    S.dirty = stored('dirty') === true;
  }
  const on = storedRecord('on');
  if (on) for (const m of MEMBERS) S.on[m] = on[m] !== false;
  if (stored('loop') === false) S.loop = false;
  if (stored('met') === true) S.met = true;
}
export function recompute(): void {
  ({ entries: S.entries, beats: S.beats } = compute(S.song));
  if (S.sel !== null && S.sel >= S.song.chords.length) S.sel = null;
  if (S.cue >= S.song.chords.length) S.cue = 0;
}
recompute();

/** 弾き始めの位置を k 番目の和音にする。b は MIDI ファイルで和音の途中から弾くときの拍（cueBeat。なければ和音の先頭） */
export function setCue(k: number, b: number | null = null): void {
  S.cue = k;
  S.cueBeat = b;
}

/* ---------- 元に戻す ---------- */
/** 元に戻す列の 1 件: 曲の保存の形（JSON）と、和音の id。id は保存の形に入らないので別に持つ（演奏中の和音を id で探すため） */
export interface Snap {
  file: string;
  ids: number[];
}
export const undo: Snap[] = [];
export const redo: Snap[] = [];
const snap = (): Snap => ({ file: JSON.stringify(toFile(S.song)), ids: S.song.chords.map((c) => c.id) });
export function remember(): void {
  undo.push(snap());
  if (undo.length > 100) undo.shift();
  redo.length = 0;
}
/**
 * 元に戻す・やり直す: from の最後の状態へ曲を戻し、今の状態を to に積む。和音は元の id のまま戻す
 * （読み直して id を振り直すと、演奏中は鳴っている和音が見つからず、もう一度鳴る）。戻せたら true
 */
export function travelTo(from: Snap[], to: Snap[]): boolean {
  const prev = from.pop(),
    f = prev && fromFile(JSON.parse(prev.file));
  if (!prev || !f) return false;
  to.push(snap());
  f.chords.forEach((c, i) => {
    c.id = prev.ids[i] ?? c.id;
  });
  S.song = f;
  S.sel = null;
  return true;
}

/* ---------- 音 ---------- */
export const audio = new CpAudio();
export const player = new Player(audio, () => ({ song: S.song, on: S.on, loop: S.loop, met: S.met }));
/* MIDI ファイルの原曲は FMシンセサイザの GM 音源で、バンドと同じ AudioContext・同じ音量と残響に通す */
const fm = new SynthAudio({
  ready: async () => ((await audio.ready()) ? (audio.ac as AudioContext) : null),
  out: () => audio.input(),
});
export const mplay = new MidiPlay(audio, fm, () => {
  const m = S.M as NonNullable<typeof S.M>;
  return { m: m.m, song: S.song, band: m.band, use: m.use, mute: m.mute, on: S.on, loop: S.loop, met: S.met };
});
fm.vol(FM_DB);

/* ---------- 今の演奏の位置 ---------- */
/** 演奏しているか（MIDI ファイルか、地図の曲か） */
export const isPlaying = (): boolean => (S.M ? mplay.playing : player.playing);
/** MIDI ファイルの拍 b を含む和音 */
export const entryAt = (b: number): number => {
  let k = 0;
  for (let j = 0; j < S.entries.length; j++) if (S.entries[j].start <= b + 1e-6) k = j;
  return k;
};
/**
 * 地図の曲で鳴っている和音の番号。編集で番号がずれるので id で探す。消えていれば同じ番号に来た次の和音で、
 * 末尾から消えていれば、繰り返しで戻る先の先頭
 */
function songK(): number {
  const o = player.playing ? player.current() : null;
  if (!o || !S.entries.length) return -1;
  const ix = S.entries.findIndex((e) => e.c.id === o.id),
    k = ix >= 0 ? ix : o.k;
  return k < S.entries.length ? k : 0;
}
/** 鳴っている和音（止めている間は −1） */
export function curK(): number {
  if (!S.M) return songK();
  const b = mplay.beat();
  return b === null ? -1 : entryAt(b);
}
/** MIDI ファイルで次に弾き始める拍 */
export const cueStart = (): number => S.cueBeat ?? S.entries[S.cue]?.start ?? 0;
/** MIDI ファイルで今いる拍: 鳴っている拍。止まっていれば（弾き始めを待つ間も）次に弾き始める拍 */
export const hereBeat = (): number => mplay.beat() ?? mplay.cued ?? cueStart();
/** MIDI ファイルの拍 b の小節（1 から） */
export function barAt(b: number): number {
  const st = S.M?.m.smf.starts ?? [];
  let n = 0;
  while (n + 1 < st.length && st[n + 1] <= b + 1e-6) n++;
  return n + 1;
}
export const playing = (): number => (S.M ? (isPlaying() ? curK() : (S.sel ?? S.cue)) : curK());
/** 演奏中に次に鳴る和音 */
export function nextOf(k: number): number {
  const n = S.song.chords.length;
  if (k < 0 || !n) return -1;
  return k + 1 < n ? k + 1 : S.loop ? 0 : -1;
}

/* ---------- 保存 ---------- */
export function saveCurrent(): void {
  if (S.M) return;
  store('song2', toFile(S.song));
  store('dirty', S.dirty);
}

/* ---------- MIDI ファイルの解析 ---------- */
/** 地図で光らせる音: 鳴らしているパートの音（打楽器は除く）。バンドの和音の音は別に足す */
export function soundingGroups(): FNote[][] {
  if (!S.M) return [];
  const { m, use, band, mute } = S.M;
  return m.parts.filter((p) => !p.drum && !mute.has(p.id) && !(band && use.has(p.id))).map((p) => p.notes);
}
/** パート use の音から推した調とコード進行（推せなければ null）。ページの状態は変えない */
export function guessChords(m: MidiSong, use: ReadonlySet<string>): ReturnType<typeof chordsOf> | null {
  const notes = m.parts.filter((p) => use.has(p.id)).flatMap((p) => p.notes),
    segs = analyze(notes, m.smf.starts, m.smf.end);
  return segs.length ? chordsOf(segs) : null;
}
/** 解析に使うパートでコード進行を推し直す */
export function reanalyze(): boolean {
  const found = S.M && guessChords(S.M.m, S.M.use);
  if (!found) return false;
  /* 和音の並びが変わるので、番号ではなく今いる拍で選び直す */
  const b = hereBeat();
  S.song.key = found.key;
  S.song.chords = found.chords;
  recompute();
  setCue(entryAt(b), isPlaying() ? null : b);
  return true;
}
