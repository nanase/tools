/**
 * リズムマシンの曲の形と、小節ごとに鳴らすパターンの決め方（DOM に触れない）。
 * 曲はパターンの棚（pats）と、小節に置いたパターンの並び（song）でできている。
 * フィルは棚のパターンに目印（fill）を付けたもので、置いた小節のほか、自動の間隔（every）と押して入れた小節（cues）で鳴る
 */
import { CLOSED_HAT, CRASH, KEYS, KIT, OPEN_HAT } from './kit';
import { PRESETS, type Rows } from './presets';

/** 打点の強さ。0 は空き、1・2・3 は弱・中・強 */
export type Level = 0 | 1 | 2 | 3;

/** パターン。grid[楽器][刻み] */
export interface Pat {
  id: number;
  name: string;
  fill: boolean;
  grid: Level[][];
}

export interface Song {
  /** 開いたプリセット（PRESETS の番号）。拍子と刻みはプリセットで決まる */
  preset: number;
  bpm: number;
  beats: number;
  sub: number;
  /** 1 小節の刻みの数 */
  n: number;
  pats: Pat[];
  /** 小節ごとに置いたパターンの id */
  song: number[];
  /** 自動と押したときに鳴らすフィル（なければ null） */
  fillId: number | null;
  /** 自動のフィルの間隔 [小節]。0 は入れない */
  every: number;
  /** フィルの後の小節の先頭でクラッシュを鳴らすか */
  crash: boolean;
  mutes: boolean[];
  /** 押して入れたフィルの小節（演奏の通算の小節。0 から） */
  cues: number[];
  nextId: number;
  /** 「自分のリズム」から呼び出した曲の名前（プリセットから開いた曲は null） */
  title: string | null;
}

/** 演奏の位置。bar は並びの中の小節、abs は演奏の通算の小節、i は小節の中の刻み */
export interface Pos {
  bar: number;
  abs: number;
  i: number;
}

/** 1 つの打点 [楽器, 強さ] */
export type Hit = readonly [number, Level];

export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const MAX_SONG = 16;
export const MAX_SHELF = 10;
export const BPM_MIN = 40;
export const BPM_MAX = 240;
export const EVERY = [0, 2, 4, 8] as const;

const level = (c: string | undefined): Level => {
  const v = Number(c);
  return v === 1 || v === 2 || v === 3 ? v : 0;
};

/** 打点の文字の表を格子にする */
export const gridOf = (rows: Rows, n: number): Level[][] =>
  KEYS.map((k) => Array.from({ length: n }, (_, i) => level(rows[k]?.[i])));

/**
 * プリセットの曲。棚はふだんのパターン（A から）・短いフィル・長いフィルの順で、並びはプリセットの song。
 * 使うフィル（自動と「次の小節にフィル」で鳴らすもの）は短いフィル。自動のフィルは入れない
 */
export function initial(index: number): Song {
  const p = PRESETS[index],
    n = p.beats * p.sub,
    base = p.pats[0],
    rows = [...p.pats.map((r, j) => (j ? { ...base, ...r } : r)), { ...base, ...p.fills[0] }, p.fills[1]],
    k = p.pats.length,
    pats: Pat[] = rows.map((r, j) => ({ id: j + 1, name: LETTERS[j], fill: j >= k, grid: gridOf(r, n) }));
  return {
    preset: index,
    bpm: p.bpm,
    beats: p.beats,
    sub: p.sub,
    n,
    pats,
    song: [...p.song].map((c) => LETTERS.indexOf(c) + 1),
    fillId: k + 1,
    every: 0,
    crash: true,
    mutes: KIT.map(() => false),
    cues: [],
    nextId: pats.length + 1,
    title: null,
  };
}

export const byId = (s: Song, id: number | null): Pat | undefined =>
  id === null ? undefined : s.pats.find((p) => p.id === id);

/** 刻みの長さ [s] */
export const stepSec = (s: Song): number => 60 / (s.bpm * s.sub);

export const first = (bar = 0, abs = bar): Pos => ({ bar, abs, i: 0 });

export const next = (s: Song, p: Pos): Pos =>
  p.i + 1 < s.n ? { ...p, i: p.i + 1 } : { bar: (p.bar + 1) % s.song.length, abs: p.abs + 1, i: 0 };

export interface Resolved {
  pat: Pat;
  /** 置いたパターンの代わりにフィルが鳴る */
  auto: boolean;
  /** 並びの中の小節 */
  slot: number;
}

/**
 * 小節に鳴らすパターン。押して入れたフィルと自動のフィル（演奏の通算の小節で数える）は、置いたパターンより優先する。
 * 並びの中の位置で数えると、並びの長さが間隔で割り切れないときに間隔がずれるため
 */
export function resolve(s: Song, bar: number, abs: number): Resolved {
  const len = s.song.length,
    b = ((bar % len) + len) % len,
    own = byId(s, s.song[b]) ?? s.pats[0],
    f = byId(s, s.fillId);
  if (f && (s.cues.includes(abs) || (s.every > 0 && (abs + 1) % s.every === 0)))
    return { pat: f, auto: own !== f, slot: b };
  return { pat: own, auto: false, slot: b };
}

/**
 * 位置で鳴らす打点。フィルの次の小節の先頭では、クラッシュを強で鳴らす（切っていなければ）。
 * from は弾き始めた小節（演奏の通算）。小節の番号で移った直後の小節では、聞いていない前の小節のフィルを数えない
 */
export function hitsAt(s: Song, p: Pos, from = 0): Hit[] {
  const pat = resolve(s, p.bar, p.abs).pat,
    after = s.crash && p.i === 0 && p.abs > from && resolve(s, p.bar - 1, p.abs - 1).pat.fill,
    hits: Hit[] = [];
  pat.grid.forEach((row, k) => {
    if (s.mutes[k]) return;
    const v: Level = k === CRASH && after ? 3 : row[p.i];
    if (v) hits.push([k, v]);
  });
  return hits;
}

/** 棚の新しいパターン。名前は使っていない最初の英字 */
export function newPat(s: Song, fill: boolean, from?: Pat): Pat {
  const used = new Set(s.pats.map((p) => p.name)),
    name = [...LETTERS].find((c) => !used.has(c)) ?? '?',
    p: Pat = {
      id: s.nextId++,
      name,
      fill,
      grid: from ? from.grid.map((r) => r.slice()) : KIT.map(() => Array<Level>(s.n).fill(0)),
    };
  s.pats.push(p);
  return p;
}

/**
 * 格子の 1 マスに打点を置く。ハイハットの開と閉は同じ楽器なので、同じ刻みに置いたらもう片方を消す（プリセットと同じ扱い）。
 * 消した側の楽器の番号を返す（なければ -1）
 */
export function setHit(p: Pat, k: number, i: number, v: Level): number {
  p.grid[k][i] = v;
  const other = k === OPEN_HAT ? CLOSED_HAT : k === CLOSED_HAT ? OPEN_HAT : -1;
  if (v && other >= 0 && p.grid[other][i]) {
    p.grid[other][i] = 0;
    return other;
  }
  return -1;
}

/** 格子の 1 マスの操作: 押した 1 マス（cycle）・左ボタンでドラッグしたマス（add）・消す（erase。右クリック・長押し・Delete） */
export type Stroke = 'cycle' | 'add' | 'erase';

/**
 * 操作したあとの強さ。変わらなければ null。
 * 押すと空きは中、打点は中 → 強 → 弱 → 中 の順に替わる。ドラッグが通ったマスは空きだけを中にし、今ある打点は変えない
 */
export function strokeLevel(v: Level, how: Stroke): Level | null {
  if (how === 'erase') return v ? 0 : null;
  if (how === 'add') return v ? null : 2;
  return v === 2 ? 3 : v === 3 ? 1 : 2;
}

/* ---------- 並びの編集 ---------- */

/**
 * 並びを変える操作。order は新しい並びの各位置にあった元の位置（差し込んだ所は -1）で、演奏の位置を合わせるのに使う
 */
export type Edit =
  | { op: 'rep'; at: number; pid: number }
  | { op: 'ins'; at: number; pid: number }
  | { op: 'move'; from: number; at: number }
  | { op: 'rm'; at: number };

export function applyEdit(s: Song, e: Edit): number[] {
  const order = s.song.map((_, j) => j);
  if (e.op === 'rep') s.song[e.at] = e.pid;
  else if (e.op === 'ins') {
    s.song.splice(e.at, 0, e.pid);
    order.splice(e.at, 0, -1);
  } else if (e.op === 'move') {
    const [id] = s.song.splice(e.from, 1),
      [o] = order.splice(e.from, 1),
      k = e.at > e.from ? e.at - 1 : e.at;
    s.song.splice(k, 0, id);
    order.splice(k, 0, o);
  } else {
    s.song.splice(e.at, 1);
    order.splice(e.at, 1);
  }
  return order;
}

/** 棚からパターンを外す。並びからも外し、並びが空になれば残りのパターンを 1 小節置く。返すのは並びの order */
export function removePat(s: Song, id: number): number[] {
  const rest = s.pats.filter((p) => p.id !== id),
    order = s.song.map((x, j) => (x === id ? -2 : j)).filter((j) => j !== -2);
  s.pats = rest;
  s.song = s.song.filter((x) => x !== id);
  if (!s.song.length) {
    s.song = [(rest.find((p) => !p.fill) ?? rest[0]).id];
    order.push(-1);
  }
  if (s.fillId === id) s.fillId = rest.find((p) => p.fill)?.id ?? null;
  return order;
}

/** フィルの指定を切り替える。使うフィルがなければ付けたものを使い、外したものを使っていればほかのフィルへ移す */
export function toggleFill(s: Song, p: Pat): void {
  p.fill = !p.fill;
  if (p.fill && s.fillId === null) s.fillId = p.id;
  if (!p.fill && s.fillId === p.id) s.fillId = s.pats.find((x) => x.fill)?.id ?? null;
}

/* ---------- 保存 ---------- */

/** ブラウザに保存する形。格子は楽器の名前ごとの打点の文字 */
export interface Saved {
  v: 1;
  preset: string;
  bpm: number;
  pats: { id: number; name: string; fill: boolean; rows: Rows }[];
  song: number[];
  fillId: number | null;
  every: number;
  crash: boolean;
  mutes: string[];
  nextId: number;
  /** 「自分のリズム」の名前（あるときだけ書く） */
  title?: string;
}

const rowsOf = (grid: Level[][]): Rows => {
  const r: Rows = {};
  grid.forEach((row, k) => {
    if (row.some((v) => v)) r[KEYS[k]] = row.map((v) => (v ? String(v) : '.')).join('');
  });
  return r;
};

/** 保存する形。並びが棚にないパターンを指していれば、その小節を外して書く（repair） */
export function save(live: Song): Saved {
  const s: Song = { ...live, song: live.song.slice() };
  repair(s);
  return {
    v: 1,
    preset: PRESETS[s.preset].key,
    bpm: s.bpm,
    pats: s.pats.map((p) => ({ id: p.id, name: p.name, fill: p.fill, rows: rowsOf(p.grid) })),
    song: s.song.slice(),
    fillId: s.fillId,
    every: s.every,
    crash: s.crash,
    mutes: KEYS.filter((_, k) => s.mutes[k]),
    nextId: s.nextId,
    ...(s.title ? { title: s.title } : {}),
  };
}

const isInt = (v: unknown): v is number => Number.isInteger(v);
/** パターンの id: 正の整数で、足しても安全な大きさ（2^31 未満） */
const isId = (v: unknown): v is number => isInt(v) && v > 0 && v < 2 ** 31;

/**
 * 並びと使うフィルが棚にあるパターンを指すようにする（保存する前と読み込んだとき）。
 * 棚にないパターンの小節は外し、並びが空になれば棚の先頭のふつうのパターンを 1 小節置く。使うフィルはフィルに指定したパターンに限る
 */
export function repair(s: Song): void {
  const ids = new Set(s.pats.map((p) => p.id));
  s.song = s.song.filter((id) => ids.has(id)).slice(0, MAX_SONG);
  if (!s.song.length) s.song = [(s.pats.find((p) => !p.fill) ?? s.pats[0]).id];
  if (!byId(s, s.fillId)?.fill) s.fillId = s.pats.find((p) => p.fill)?.id ?? null;
  s.nextId = Math.max(s.nextId, ...s.pats.map((p) => p.id + 1));
  /* ハイハットの開と閉は同じ刻みに置かない（以前のバージョンの保存や手で直した保存）。両方あれば閉を残す */
  for (const p of s.pats)
    p.grid[OPEN_HAT].forEach((v, i) => {
      if (v && p.grid[CLOSED_HAT][i]) p.grid[OPEN_HAT][i] = 0;
    });
}

/** 保存した形を曲に戻す。読めない所があれば null（保存は使わない） */
export function load(v: unknown): Song | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Partial<Saved>,
    preset = PRESETS.findIndex((p) => p.key === o.preset);
  if (o.v !== 1 || preset < 0 || !Array.isArray(o.pats) || !Array.isArray(o.song) || !Array.isArray(o.mutes))
    return null;
  const s = initial(preset);
  const pats: Pat[] = [];
  for (const p of o.pats as unknown[]) {
    const q = p as Partial<Saved['pats'][number]>;
    if (!q || !isId(q.id) || typeof q.name !== 'string' || typeof q.fill !== 'boolean' || !q.rows) return null;
    if (typeof q.rows !== 'object' || pats.some((x) => x.id === q.id)) return null;
    /* 楽器の行は打点の文字。ほかの形があれば読まない */
    if (Object.values(q.rows).some((r) => typeof r !== 'string')) return null;
    pats.push({ id: q.id, name: q.name.slice(0, 2), fill: q.fill, grid: gridOf(q.rows, s.n) });
  }
  if (!pats.length) return null;
  /* 棚にないパターンを指す小節と使うフィルは、曲全体を捨てずにその所だけ外す（repair） */
  s.pats = pats.slice(0, MAX_SHELF);
  s.song = (o.song as unknown[]).filter(isInt);
  s.fillId = isInt(o.fillId) ? o.fillId : null;
  if (isInt(o.bpm)) s.bpm = Math.min(BPM_MAX, Math.max(BPM_MIN, o.bpm));
  if (EVERY.includes(o.every as (typeof EVERY)[number])) s.every = o.every as number;
  if (typeof o.crash === 'boolean') s.crash = o.crash;
  s.mutes = KEYS.map((k) => (o.mutes as unknown[]).includes(k));
  /* 次の id は保存した値を使わず、棚の id から決め直す（repair） */
  s.nextId = 0;
  if (typeof o.title === 'string' && o.title.trim()) s.title = o.title.trim();
  repair(s);
  return s;
}
