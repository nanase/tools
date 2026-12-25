/** 演奏する曲。どの曲も、楽器を替えるとオクターブ単位で移し、すべての音が音域に入る楽器でだけ弾く */
import { evenLine, type Line } from '@lib/music/transport';
import { notes as galop } from './galop';
import { KIND_IDS, KINDS, type Kind, type KindId } from './kinds';
import { notes as bwv846 } from './scores/bwv846';
import { notes as bwv1007 } from './scores/bwv1007';
import { notes as entertainer } from './scores/entertainer';
import { notes as gymnopedie1 } from './scores/gymnopedie1';
import { notes as minuet } from './scores/minuet';
import { notes as frenchSong } from './scores/old-french-song';
import type { ScoreNote } from './scores/types';
import { notes as soldiers } from './scores/wooden-soldiers';
import type { MalletId } from './tone';

export type SongId = 'cello' | 'prelude' | 'galop' | 'rag' | 'gymno' | 'french' | 'minuet' | 'soldiers';
interface Source {
  id: SongId;
  name: string;
  by: string;
  /** この曲を薦める楽器とばち */
  kind: KindId;
  mallet: MalletId;
  /** 薦める楽器で弾くときに、楽譜から移す幅 [半音] */
  up: number;
  /** 速さ [拍/分]（4 分音符を 1 拍にする） */
  bpm: number;
  /** 1 小節の拍の数 */
  bar: number;
  /** 伴奏として弱く叩く音 */
  soft?: (x: ScoreNote) => boolean;
  notes: () => ScoreNote[];
}
export const SOURCES: readonly Source[] = [
  {
    id: 'cello',
    name: '無伴奏チェロ組曲 第 1 番',
    by: 'バッハ',
    kind: 'marimba',
    mallet: 'yarn',
    up: 0,
    bpm: 66,
    bar: 4,
    notes: bwv1007,
  },
  {
    id: 'prelude',
    name: '前奏曲 ハ長調 BWV 846',
    by: 'バッハ',
    kind: 'marimba',
    mallet: 'yarn',
    up: 0,
    bpm: 66,
    bar: 4,
    notes: bwv846,
  },
  {
    id: 'galop',
    name: '天国と地獄',
    by: 'オッフェンバック',
    kind: 'xylo',
    mallet: 'plastic',
    up: 12,
    bpm: 144,
    bar: 2,
    notes: galop,
  },
  {
    id: 'rag',
    name: 'ジ・エンターテイナー',
    by: 'ジョプリン',
    kind: 'xylo',
    mallet: 'plastic',
    up: 0,
    bpm: 76,
    bar: 2,
    notes: entertainer,
  },
  {
    id: 'gymno',
    name: 'ジムノペディ 第 1 番',
    by: 'サティ',
    kind: 'vibes',
    mallet: 'yarn',
    up: 12,
    bpm: 74,
    bar: 3,
    soft: (x) => x.n < 57 || (x.n < 67 && x.d <= 2),
    notes: gymnopedie1,
  },
  {
    id: 'french',
    name: '古いフランスの歌',
    by: 'チャイコフスキー',
    kind: 'vibes',
    mallet: 'yarn',
    up: 12,
    bpm: 66,
    bar: 2,
    soft: (x) => x.h === 1,
    notes: frenchSong,
  },
  {
    id: 'minuet',
    name: 'メヌエット ト長調',
    by: 'ペツォールト',
    kind: 'glock',
    mallet: 'plastic',
    up: 24,
    bpm: 126,
    bar: 3,
    notes: minuet,
  },
  {
    id: 'soldiers',
    name: '木の兵隊の行進',
    by: 'チャイコフスキー',
    kind: 'glock',
    mallet: 'plastic',
    up: 24,
    bpm: 92,
    bar: 2,
    notes: soldiers,
  },
];

/** 楽譜の音の下の端と上の端 */
function range(s: Source): readonly [number, number] {
  let lo = 127,
    hi = 0;
  for (const { n } of s.notes()) {
    lo = Math.min(lo, n);
    hi = Math.max(hi, n);
  }
  return [lo, hi];
}
const ranges = new Map<SongId, readonly [number, number]>();
const rangeOf = (s: Source): readonly [number, number] => {
  const r = ranges.get(s.id) ?? range(s);
  ranges.set(s.id, r);
  return r;
};
/**
 * 曲を楽器 k で弾くときに、楽譜から移す幅 [半音]。薦める楽器で弾く高さに最も近いオクターブを選ぶ。
 * どう移しても音域に入らない音が残るなら null
 */
export function shiftOf(s: Source, k: Kind): number | null {
  const [lo, hi] = rangeOf(s),
    a = Math.ceil((k.lo - lo - s.up) / 12),
    b = Math.floor((k.hi - hi - s.up) / 12);
  return a > b ? null : s.up + 12 * Math.min(b, Math.max(a, 0));
}
/** 楽器 k で弾ける曲。薦める曲を先に並べる */
export function songsFor(k: Kind): readonly Source[] {
  const ok = SOURCES.filter((s) => shiftOf(s, k) !== null);
  return [...ok.filter((s) => s.kind === k.id), ...ok.filter((s) => s.kind !== k.id)];
}
export const sourceOf = (id: string): Source => SOURCES.find((s) => s.id === id) ?? SOURCES[0];

export interface Note {
  /** 始まりと長さ [拍] */
  t: number;
  d: number;
  n: number;
  /** 叩く強さ（0〜1） */
  v: number;
}
export interface Song {
  id: SongId;
  /** 薦める楽器で弾く高さとの差 [オクターブ] */
  oct: number;
  notes: Note[];
  line: Line;
  bpm: number;
}
/** 楽器 k で弾く形にした曲 */
export function songFor(id: SongId, k: Kind): Song {
  const s = sourceOf(id),
    up = shiftOf(s, k);
  if (up === null) throw new Error(`${s.name} は${k.name}の音域に収まりません`);
  const notes = s
      .notes()
      .map((x) => ({ t: x.t, d: x.d, n: x.n + up, v: strength(s, x) }))
      .sort((a, b) => a.t - b.t || a.n - b.n),
    end = Math.max(...notes.map((x) => x.t + x.d));
  return {
    id,
    oct: (up - s.up) / 12,
    notes,
    bpm: s.bpm,
    line: evenLine({ bar: s.bar, pickup: 0, end, sec: (b) => (60 * b) / s.bpm }),
  };
}
/** 強弱の書かれていない楽譜に付ける強さ: 小節の頭と拍の頭を少し強く、伴奏を弱くする */
function strength(s: Source, x: ScoreNote): number {
  const on = (step: number): boolean => Math.abs(x.t / step - Math.round(x.t / step)) < 0.01,
    v = on(s.bar) ? 1 : on(1) ? 0.88 : 0.76;
  return s.soft?.(x) ? v * 0.55 : v;
}
/** 楽器ごとに、弾ける曲の番号の一覧（画面を作るときに使う） */
export const PLAYABLE: Record<KindId, readonly SongId[]> = Object.fromEntries(
  KIND_IDS.map((id) => [id, songsFor(KINDS[id]).map((s) => s.id)]),
) as Record<KindId, SongId[]>;
