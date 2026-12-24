/** 「自分の曲」: 名前を付けてブラウザに保存した円筒の一覧。DOM に触れない */
import { type Packed, pack, unpack, type Work } from './work';

export interface Mine {
  name: string;
  work: Packed;
}
/**
 * 一覧を置く localStorage のキー。ページの設定（lib/ui/store.ts）とは別にし、見出しの「もとに戻す」では消さない。
 * ほかのタブの保存を消さないよう、書く直前に読み直す
 */
export const MINE_STORE = 'music-box:mine';
/** 保存できる曲の数と、名前の長さ [字] */
export const MAX_MINE = 20,
  NAME_MAX = 24;

/** 名前を整える（前後の空白を除き、続く空白を 1 つにし、長さを切る） */
export const cleanName = (s: string): string => [...s.trim().replace(/\s+/g, ' ')].slice(0, NAME_MAX).join('').trim();
/** 名前を空にしたときの名前: 「曲 1」から、まだ使っていない番号 */
export function defaultName(list: readonly Mine[]): string {
  let i = 1;
  while (list.some((m) => m.name === `曲 ${i}`)) i++;
  return `曲 ${i}`;
}
/** 保存した一覧を読む。形が違う曲と、名前の空・重複は飛ばし、ほかは残す */
export function readMine(v: readonly unknown[]): Mine[] {
  const out: Mine[] = [];
  for (const x of v) {
    const m = x as Partial<Mine> | null,
      name = typeof m?.name === 'string' ? cleanName(m.name) : '',
      w = unpack(m?.work);
    if (name && w && !out.some((o) => o.name === name)) out.push({ name, work: pack(w) });
    if (out.length >= MAX_MINE) break;
  }
  return out;
}
/** 曲を名前で保存する。同じ名前があれば上書きし、なければ末尾に足す。一覧がいっぱいで新しい名前なら null */
export function putMine(list: readonly Mine[], name: string, w: Work): Mine[] | null {
  const m = { name, work: pack(w) };
  if (list.some((x) => x.name === name)) return list.map((x) => (x.name === name ? m : x));
  return list.length < MAX_MINE ? [...list, m] : null;
}
export const dropMine = (list: readonly Mine[], name: string): Mine[] => list.filter((m) => m.name !== name);

/** 一覧を localStorage から読む。まだないか localStorage を使えなければ空、一覧そのものが壊れていれば null */
export function loadMine(): Mine[] | null {
  try {
    const raw = localStorage.getItem(MINE_STORE);
    if (raw === null) return [];
    try {
      const v: unknown = JSON.parse(raw);
      return Array.isArray(v) ? readMine(v) : null;
    } catch {
      return null;
    }
  } catch {
    return [];
  }
}
/** 一覧を書く（空なら消す）。書けなければ false */
export function writeMine(list: readonly Mine[]): boolean {
  try {
    if (list.length) localStorage.setItem(MINE_STORE, JSON.stringify(list));
    else localStorage.removeItem(MINE_STORE);
    return true;
  } catch {
    return false;
  }
}
