/**
 * 「自分のリズム」: 名前を付けてブラウザに保存した曲の一覧（DOM に触れない）。
 * 1 曲は保存の形（song.ts の Saved）と名前で、棚のパターン・並び・テンポ・使うフィル・自動の間隔・クラッシュ・消音を持つ。
 * 決まりは design/pages/rhythm-machine.md の「自分のリズム」
 */
import { load, type Saved, type Song, save } from './song';

export interface Mine {
  name: string;
  song: Saved;
}

/**
 * 一覧を置く localStorage のキー。ページの設定（store.ts）とは別にし、ヘッダの「初期設定に戻す」では消さない。
 * ほかのタブと食い違わないよう、保存・上書き・削除の直前に読み直す（コード進行の library.ts と同じ）
 */
export const MINE_STORE = 'rhythm-machine:mine';

/** 保存できる曲の数 */
export const MAX_MINE = 20;
/** 名前の長さ [字] */
export const NAME_MAX = 16;

/** 名前を整える（前後の空白を除き、続く空白を 1 つにし、長さを切る） */
export const cleanName = (s: string): string => s.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX);

/** 名前を空にしたときの名前: 「リズム 1」から、まだ使っていない番号 */
export function defaultName(list: readonly Mine[]): string {
  for (let i = 1; ; i++) {
    const n = `リズム ${i}`;
    if (!list.some((m) => m.name === n)) return n;
  }
}

/**
 * 保存した一覧を読む。読めない曲（形が違う・パターンがない）と名前の空・重複は飛ばし、ほかは残す。
 * 曲の中の壊れた所（棚にないパターンを指す小節など）は、作業中の曲と同じく load の repair で直す
 */
export function readMine(v: unknown): Mine[] {
  if (!Array.isArray(v)) return [];
  const out: Mine[] = [];
  for (const x of v as unknown[]) {
    /* 1 曲の思いがけない形（例外）は、その曲だけを飛ばす */
    try {
      const m = x as Partial<Mine> | null;
      if (!m || typeof m.name !== 'string') continue;
      const name = cleanName(m.name),
        s = load(m.song);
      if (!name || !s || out.some((o) => o.name === name)) continue;
      out.push({ name, song: save(s) });
    } catch {
      continue;
    }
    if (out.length >= MAX_MINE) break;
  }
  return out;
}

/** 呼び出す曲（名前を付けて、修復した曲）。読めなければ null */
export function openMine(m: Mine): Song | null {
  const s = load(m.song);
  if (s) s.title = m.name;
  return s;
}

/**
 * 曲を名前で保存する。同じ名前があれば上書きし、なければ末尾に足す。
 * 一覧がいっぱいで新しい名前なら null（保存しない）
 */
export function putMine(list: readonly Mine[], name: string, s: Song): { list: Mine[]; replaced: boolean } | null {
  const song = save({ ...s, title: name }),
    j = list.findIndex((m) => m.name === name);
  if (j >= 0) return { list: list.map((m, k) => (k === j ? { name, song } : m)), replaced: true };
  if (list.length >= MAX_MINE) return null;
  return { list: [...list, { name, song }], replaced: false };
}

/** 名前の曲を一覧から外す */
export const dropMine = (list: readonly Mine[], name: string): Mine[] => list.filter((m) => m.name !== name);

/** 一覧そのものが読めないときに、元のデータを写して残すキー */
export const MINE_BROKEN = 'rhythm-machine:mine-broken';

/**
 * 保存した一覧を localStorage から読む。まだないか localStorage を使えなければ空。
 * 一覧そのものが読めない（JSON が壊れている・配列でない）ときは null で、空の一覧と区別する（元のデータを上書きしないため）
 */
export function loadMine(): Mine[] | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(MINE_STORE);
  } catch {
    return [];
  }
  if (raw === null) return [];
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  return Array.isArray(v) ? readMine(v) : null;
}

/** 読めない一覧を MINE_BROKEN へ写す。写せたら true。前に写したものが残っていれば上書きせず false */
export function stashBroken(): boolean {
  try {
    const raw = localStorage.getItem(MINE_STORE);
    if (raw === null) return true;
    if (localStorage.getItem(MINE_BROKEN) !== null) return false;
    localStorage.setItem(MINE_BROKEN, raw);
    return true;
  } catch {
    return false;
  }
}

/** 一覧を書く（空なら消す）。書けなければ（容量・プライベートブラウズなど）false */
export function writeMine(list: readonly Mine[]): boolean {
  try {
    if (list.length) localStorage.setItem(MINE_STORE, JSON.stringify(list));
    else localStorage.removeItem(MINE_STORE);
    return true;
  } catch {
    return false;
  }
}

/** 以前のバージョンがページの設定の中に置いた一覧（old）を、今の一覧に追加する。同じ名前は今の一覧を残し、上限で切る */
export function mergeMine(cur: readonly Mine[], old: unknown): Mine[] {
  const out = [...cur];
  for (const m of readMine(old)) {
    if (out.length >= MAX_MINE) break;
    if (!out.some((o) => o.name === m.name)) out.push(m);
  }
  return out;
}
