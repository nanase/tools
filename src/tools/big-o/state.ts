/** 比べている式の一覧・選んだ式・はめる前の見本。変えるたびに保存し、onChange の購読へ次の描画で 1 回だけ知らせる */
import { store, stored } from '@lib/ui/store';
import { isAlgo } from './algorithms';
import { type E, same } from './expr';
import { pack, unpack } from './pack';
import { PRESETS } from './parts';

export interface Item {
  id: number;
  /** 色の番号（1〜MAX）。並べ替えても変えない */
  c: number;
  e: E;
  /** 「アルゴリズムの例」から足したときの項目 */
  algo?: string;
}
/** 同時に比べられる式の数。色の数と同じ */
export const MAX = 8;
/** 取り消せる回数 */
const PAST = 100;
/** 式を変える・足す・外す前の一覧と、選んでいた式。Item は書き換えずに作り直すので、並びだけを保存する */
const past: { items: Item[]; sel: number }[] = [];
export const canUndo = (): boolean => past.length > 0;
function keep(): void {
  past.push({ items: S.items, sel: S.sel });
  if (past.length > PAST) past.shift();
}
const KEY = 'items';

let seq = 1;
export const S = {
  items: [] as Item[],
  sel: 0,
  /** はめる前の見本。選んだ式に重ねて描く */
  pv: null as E | null,
};
const subs: (() => void)[] = [];
export const onChange = (f: () => void): void => {
  subs.push(f);
};
let queued = false;
export const emit = (): void => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    for (const f of subs) f();
  });
};
/** 保存してから知らせる */
function changed(): void {
  store(KEY, {
    sel: S.items.findIndex((i) => i.id === S.sel),
    list: S.items.map((i) => ({ e: pack(i.e), c: i.c, algo: i.algo })),
  });
  emit();
}

export const cur = (): Item => S.items.find((i) => i.id === S.sel) ?? S.items[0];
const freeColor = (): number => {
  let c = 1;
  while (S.items.some((i) => i.c === c)) c++;
  return c;
};
const make = (e: E, c: number, algo?: string): Item => ({ id: seq++, c, e, algo });

export function addItem(e: E, algo?: string): void {
  if (S.items.length >= MAX) return;
  const it = make(e, freeColor(), algo);
  keep();
  S.items = [...S.items, it];
  S.sel = it.id;
  S.pv = null;
  changed();
}
/** 式を外す。最後の 1 つは外さない */
export function removeItem(id: number): void {
  const i = S.items.findIndex((x) => x.id === id);
  if (i < 0 || S.items.length < 2) return;
  keep();
  S.items = S.items.filter((x) => x.id !== id);
  if (S.sel === id) S.sel = S.items[Math.min(i, S.items.length - 1)].id;
  S.pv = null;
  changed();
}
export function select(id: number): void {
  S.sel = id;
  S.pv = null;
  changed();
}
export function edit(e: E): void {
  const it = cur();
  S.pv = null;
  if (same(it.e, e)) return;
  keep();
  S.items = S.items.map((i) => (i === it ? { ...i, e } : i));
  changed();
}
export function undo(): void {
  const p = past.pop();
  if (p) {
    S.items = p.items;
    S.sel = p.sel;
  }
  S.pv = null;
  changed();
}

/** 保存した一覧を読む。1 つも読めなければ null */
function load(v: unknown): { items: Item[]; sel: number } | null {
  if (!v || typeof v !== 'object') return null;
  const { list, sel } = v as { list?: unknown; sel?: unknown };
  if (!Array.isArray(list)) return null;
  const items: Item[] = [],
    used = new Set<number>();
  let on = 0;
  list.slice(0, MAX).forEach((q: { e?: unknown; c?: unknown; algo?: unknown } | null, i) => {
    const e = unpack(q?.e),
      c = Number(q?.c);
    if (!e || !Number.isInteger(c) || c < 1 || c > MAX || used.has(c)) return;
    used.add(c);
    const it = make(e, c, typeof q?.algo === 'string' && isAlgo(q.algo) ? q.algo : undefined);
    items.push(it);
    if (i === sel) on = it.id;
  });
  return items.length ? { items, sel: on || items[0].id } : null;
}
/** 保存した一覧か、既定の式を並べる */
export function init(keys: readonly string[], sel: string): void {
  const s = load(stored(KEY));
  if (s) {
    S.items = s.items;
    S.sel = s.sel;
    return;
  }
  const ps = PRESETS.filter((p) => keys.includes(p.k));
  S.items = ps.map((p, i) => make(p.make(), i + 1));
  S.sel = S.items[ps.findIndex((p) => p.k === sel)]?.id ?? S.items[0].id;
}
