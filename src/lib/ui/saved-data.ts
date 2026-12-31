/** サイトの保存内容を画面に依存せず扱う。ファイルのパスには BASE を含めない。 */
import { revisionKey } from './saved-revision';

export const SAVED_VERSION = 1;
/**
 * Web Storage の一般的な localStorage 上限はオリジンあたり 5 MiB。
 * UTF-16 の 1 文字が JSON のエスケープで最大 6 バイトになっても収まる余裕を取る。
 * https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
 */
export const MAX_SAVED_BYTES = 32 * 1024 * 1024;
export const EXTRA_KEYS = {
  'chord-progression:saved2': 'chord-progression',
  'music-box:mine': 'music-box',
  'rhythm-machine:mine': 'rhythm-machine',
  'rhythm-machine:mine-broken': 'rhythm-machine',
  'lap:view': 'laplace',
  'zt:view': 'z-transform',
} as const;
type ExtraKey = keyof typeof EXTRA_KEYS;
type SongKey = 'chord-progression:saved2' | 'music-box:mine' | 'rhythm-machine:mine';
export type SavedPage = { settings?: Record<string, unknown>; extra?: Partial<Record<ExtraKey, unknown>> };
export type SavedFile = { version: 1; pages: Record<string, SavedPage>; theme?: 'light' | 'dark' };
export type Failure = 'file' | 'size' | 'argument' | 'storage' | 'capacity' | 'rollback';
export type Result<T> = { ok: true; value: T } | { ok: false; reason: Failure };
export type Skipped = { page: string; key: string; reason: 'format' | 'unknown' | 'limit' };
export type PageSummary = { settings: boolean; overwrite: boolean; added: number; duplicate: number; skipped: number };
export type ImportReport = {
  pages: Record<string, PageSummary>;
  settingsImported: number;
  songsAdded: Record<SongKey, number>;
  duplicates: number;
  skippedPages: number;
  skipped: Skipped[];
  theme: boolean;
};
export type ExportReport = { file: SavedFile; skipped: Skipped[] };
export type Inventory = { pages: { id: string; songs: number }[]; theme: boolean; skipped: Skipped[] };
export type Options = { pages?: readonly string[]; knownIds?: ReadonlySet<string>; mode?: 'keep' | 'replace' };
const SONG_KEYS: readonly SongKey[] = ['chord-progression:saved2', 'music-box:mine', 'rhythm-machine:mine'];
const own = (o: object, k: string): boolean => Object.hasOwn(o, k);
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const size = (s: string): number => new TextEncoder().encode(s).length;
const validBase = (base: string): boolean => base.startsWith('/') && base.endsWith('/');
const validId = (id: string, known?: ReadonlySet<string>): boolean =>
  id === 'index' || (/^[a-z0-9-]+$/.test(id) && (!known || known.has(id)));
const pathOf = (id: string, base: string): string => `${base}${id === 'index' ? '' : `${id}/`}`;
const isSongKey = (key: string): key is SongKey => (SONG_KEYS as readonly string[]).includes(key);
const failure = (error: unknown): Failure =>
  error instanceof Error && error.name === 'QuotaExceededError' ? 'capacity' : 'storage';

/** 入れ子の深さの上限。ブロックのプログラムは、ブロックを入れるたびに深くなる */
const MAX_DEPTH = 200;
/** 保存してよい値か。危険なプロパティ名は拒否する。大きさはファイル全体の上限で抑える */
function jsonValue(v: unknown, depth = 0): boolean {
  if (depth > MAX_DEPTH) return false;
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.every((x) => jsonValue(x, depth + 1));
  return (
    object(v) &&
    Object.entries(v).every(
      ([k, x]) => !['__proto__', 'constructor', 'prototype'].includes(k) && jsonValue(x, depth + 1),
    )
  );
}
const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) =>
    object(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x,
  );
const maxSongs = (key: SongKey): number => (key === 'chord-progression:saved2' ? 50 : 20);
const songField = (key: SongKey): 'file' | 'work' | 'song' =>
  key === 'chord-progression:saved2' ? 'file' : key === 'music-box:mine' ? 'work' : 'song';
function cleanName(key: SongKey, name: string): string {
  if (key === 'music-box:mine') return [...name.trim().replace(/\s+/g, ' ')].slice(0, 24).join('').trim();
  if (key === 'rhythm-machine:mine') return name.trim().replace(/\s+/g, ' ').slice(0, 16);
  return name.trim();
}
/** 曲の詳細は各ページが読み込み時に検査する。 */
function songItem(key: SongKey, item: unknown): item is Record<string, unknown> {
  return (
    object(item) &&
    typeof item.name === 'string' &&
    !!cleanName(key, item.name) &&
    object(item[songField(key)]) &&
    jsonValue(item) &&
    size(JSON.stringify(item)) <= MAX_SAVED_BYTES &&
    (key !== 'chord-progression:saved2' || (typeof item.at === 'number' && Number.isFinite(item.at)))
  );
}
function renamed(key: SongKey, name: string, existing: readonly Record<string, unknown>[]): string {
  const used = (n: string) => existing.some((x) => cleanName(key, String(x.name)) === n);
  const initial = cleanName(key, name);
  if (!used(initial)) return initial;
  const limit = key === 'music-box:mine' ? 24 : key === 'rhythm-machine:mine' ? 16 : 60;
  let n = 2,
    result: string;
  do {
    const suffix = ` (${n++})`;
    result = `${[...initial]
      .slice(0, limit - suffix.length)
      .join('')
      .trimEnd()}${suffix}`;
  } while (used(result));
  return result;
}
function settingsId(key: string, base: string): string | null {
  const prefix = `settings:${base}`;
  if (!key.startsWith(prefix)) return null;
  const rest = key.slice(prefix.length);
  if (!rest) return 'index';
  return /^[a-z0-9-]+\/$/.test(rest) ? rest.slice(0, -1) : null;
}
function idsInStorage(storage: Storage, base: string): Set<string> {
  const ids = new Set<string>();
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key) continue;
    const id = settingsId(key, base);
    if (id) ids.add(id);
    if (own(EXTRA_KEYS, key)) ids.add(EXTRA_KEYS[key as ExtraKey]);
  }
  return ids;
}
function optionsValid(base: string, opts: Options): boolean {
  return (
    validBase(base) &&
    (!opts.pages || opts.pages.every((id) => validId(id, opts.knownIds))) &&
    (!opts.mode || opts.mode === 'keep' || opts.mode === 'replace')
  );
}
function readExtra(key: ExtraKey, raw: string): unknown {
  return isSongKey(key) ? JSON.parse(raw) : raw;
}
function extraValid(key: ExtraKey, value: unknown): boolean {
  if (isSongKey(key)) return Array.isArray(value);
  if (key === 'lap:view' || key === 'zt:view') return value === 'all' || value === 'one';
  return typeof value === 'string';
}

/** 保存済みのページと曲の件数。配色は独立して返す。 */
export function listSaved(storage: Storage, base: string, knownIds?: ReadonlySet<string>): Result<Inventory> {
  if (!validBase(base)) return { ok: false, reason: 'argument' };
  try {
    const skipped: Skipped[] = [],
      result: Inventory['pages'] = [];
    for (const id of idsInStorage(storage, base)) {
      if (!validId(id, knownIds)) {
        skipped.push({ page: id, key: '', reason: 'unknown' });
        continue;
      }
      let songs = 0;
      for (const key of SONG_KEYS) {
        if (EXTRA_KEYS[key] !== id) continue;
        const raw = storage.getItem(key);
        if (raw === null) continue;
        try {
          const list: unknown = JSON.parse(raw);
          if (!Array.isArray(list)) throw new Error();
          for (const item of list) {
            if (songItem(key, item)) songs++;
            else skipped.push({ page: id, key, reason: 'format' });
          }
        } catch {
          skipped.push({ page: id, key, reason: 'format' });
        }
      }
      result.push({ id, songs });
    }
    result.sort((a, b) => a.id.localeCompare(b.id));
    return { ok: true, value: { pages: result, theme: storage.getItem('theme') !== null, skipped } };
  } catch (e) {
    return { ok: false, reason: failure(e) };
  }
}

/** 全体、または指定ページをファイルにする。個別の不正データは飛ばして返す。 */
export function exportSaved(storage: Storage, base: string, opts: Options = {}): Result<ExportReport> {
  if (!optionsValid(base, opts)) return { ok: false, reason: 'argument' };
  try {
    const file: SavedFile = { version: 1, pages: Object.create(null) },
      skipped: Skipped[] = [];
    for (const id of idsInStorage(storage, base)) {
      if (opts.pages && !opts.pages.includes(id)) continue;
      if (!validId(id, opts.knownIds)) {
        skipped.push({ page: id, key: '', reason: 'unknown' });
        continue;
      }
      const entry: SavedPage = {},
        raw = storage.getItem(`settings:${pathOf(id, base)}`);
      if (raw !== null) {
        try {
          const value: unknown = JSON.parse(raw);
          if (!object(value) || !jsonValue(value)) throw new Error();
          entry.settings = value;
        } catch {
          skipped.push({ page: id, key: 'settings', reason: 'format' });
        }
      }
      for (const key of Object.keys(EXTRA_KEYS) as ExtraKey[]) {
        if (EXTRA_KEYS[key] !== id) continue;
        const stored = storage.getItem(key);
        if (stored === null) continue;
        try {
          const value = readExtra(key, stored);
          if (!extraValid(key, value)) throw new Error();
          let result = value;
          if (isSongKey(key) && Array.isArray(value)) {
            result = value.filter((item) => {
              if (songItem(key, item)) return true;
              skipped.push({ page: id, key, reason: 'format' });
              return false;
            });
          }
          entry.extra ??= {};
          entry.extra[key] = result;
        } catch {
          skipped.push({ page: id, key, reason: 'format' });
        }
      }
      if (entry.settings !== undefined || entry.extra !== undefined) file.pages[id] = entry;
    }
    if (!opts.pages) {
      const theme = storage.getItem('theme');
      if (theme === 'dark' || theme === 'light') file.theme = theme;
      else if (theme !== null) skipped.push({ page: '', key: 'theme', reason: 'format' });
    }
    if (size(JSON.stringify(file)) > MAX_SAVED_BYTES) return { ok: false, reason: 'size' };
    return { ok: true, value: { file, skipped } };
  } catch (e) {
    return { ok: false, reason: failure(e) };
  }
}

type Change = { key: string; value: string | null; page: string };
type Plan = { report: ImportReport; changes: Change[] };
function emptyReport(): ImportReport {
  return {
    pages: Object.create(null),
    settingsImported: 0,
    songsAdded: { 'chord-progression:saved2': 0, 'music-box:mine': 0, 'rhythm-machine:mine': 0 },
    duplicates: 0,
    skippedPages: 0,
    skipped: [],
    theme: false,
  };
}
/** 全体の形・バージョン・サイズだけを全体エラーにし、ページと曲は個別に検査する。 */
function planImport(storage: Storage, base: string, text: string, opts: Options): Result<Plan> {
  if (!optionsValid(base, opts)) return { ok: false, reason: 'argument' };
  if (size(text) > MAX_SAVED_BYTES) return { ok: false, reason: 'size' };
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'file' };
  }
  if (
    !object(input) ||
    input.version !== SAVED_VERSION ||
    !object(input.pages) ||
    Object.keys(input).some((x) => !['version', 'pages', 'theme'].includes(x))
  )
    return { ok: false, reason: 'file' };
  try {
    const report = emptyReport(),
      changes: Change[] = [],
      badPages = new Set<string>();
    const skip = (page: string, key: string, reason: Skipped['reason']) => {
      report.skipped.push({ page, key, reason });
    };
    for (const [id, entry] of Object.entries(input.pages)) {
      if (opts.pages && !opts.pages.includes(id)) continue;
      if (!validId(id, opts.knownIds)) {
        skip(id, '', 'unknown');
        badPages.add(id);
        continue;
      }
      if (!object(entry)) {
        skip(id, '', 'format');
        badPages.add(id);
        continue;
      }
      const summary: PageSummary = { settings: false, overwrite: false, added: 0, duplicate: 0, skipped: 0 };
      let importedSetting = false;
      report.pages[id] = summary;
      for (const key of Object.keys(entry)) if (!['settings', 'extra'].includes(key)) skip(id, key, 'unknown');
      const key = `settings:${pathOf(id, base)}`,
        old = storage.getItem(key);
      if (own(entry, 'settings')) {
        if (!object(entry.settings) || !jsonValue(entry.settings)) {
          skip(id, 'settings', 'format');
          if (!object(entry.extra) || !Object.keys(entry.extra).length) badPages.add(id);
        } else {
          summary.settings = true;
          summary.overwrite = old !== null && opts.mode !== 'keep';
          if (old === null || opts.mode !== 'keep') {
            changes.push({ key, value: JSON.stringify(entry.settings), page: id });
            importedSetting = true;
          }
        }
      }
      if (entry.extra !== undefined && !object(entry.extra)) {
        skip(id, 'extra', 'format');
      }
      const extra = object(entry.extra) ? entry.extra : {};
      for (const [name, value] of Object.entries(extra)) {
        if (!own(EXTRA_KEYS, name) || EXTRA_KEYS[name as ExtraKey] !== id) {
          skip(id, name, 'unknown');
          continue;
        }
        const extraKey = name as ExtraKey;
        if (!extraValid(extraKey, value) || (!isSongKey(name) && !jsonValue(value))) {
          skip(id, name, 'format');
          continue;
        }
        const previous = storage.getItem(name);
        if (!isSongKey(name)) {
          const chapter = name === 'lap:view' || name === 'zt:view';
          const canWrite = previous === null || (opts.mode !== 'keep' && name !== 'rhythm-machine:mine-broken');
          if (chapter) {
            summary.settings = true;
            summary.overwrite ||= previous !== null && canWrite;
          }
          if (canWrite) {
            changes.push({ key: name, value: String(value), page: id });
            if (chapter) importedSetting = true;
          }
          continue;
        }
        let current: unknown = [];
        if (previous !== null) {
          try {
            current = JSON.parse(previous);
          } catch {
            current = null;
          }
        }
        if (!Array.isArray(current)) {
          skip(id, name, 'format');
          summary.skipped += (value as unknown[]).length;
          continue;
        }
        const merged: unknown[] = [...current],
          accepted = current.filter((item): item is Record<string, unknown> => {
            if (songItem(name, item)) return true;
            skip(id, name, 'format');
            summary.skipped++;
            return false;
          }),
          field = songField(name);
        for (const item of value as unknown[]) {
          if (!songItem(name, item)) {
            skip(id, name, 'format');
            summary.skipped++;
            continue;
          }
          if (accepted.some((x) => stable(x[field]) === stable(item[field]))) {
            summary.duplicate++;
            report.duplicates++;
            continue;
          }
          if (accepted.length >= maxSongs(name)) {
            skip(id, name, 'limit');
            summary.skipped++;
            continue;
          }
          const added = { ...item, name: renamed(name, item.name as string, accepted) };
          merged.push(added);
          accepted.push(added);
          summary.added++;
          report.songsAdded[name]++;
        }
        if (summary.added) changes.push({ key: name, value: JSON.stringify(merged), page: id });
      }
      if (importedSetting) report.settingsImported++;
    }
    if (!opts.pages && own(input, 'theme')) {
      if (input.theme !== 'light' && input.theme !== 'dark') skip('', 'theme', 'format');
      else if (opts.mode !== 'keep' || storage.getItem('theme') === null) {
        changes.push({ key: 'theme', value: input.theme, page: 'index' });
        report.theme = true;
      }
    }
    report.skippedPages = badPages.size;
    return { ok: true, value: { report, changes } };
  } catch (e) {
    return { ok: false, reason: failure(e) };
  }
}

/** 読み込み前に、書き込まず結果を確認する。 */
export function previewSaved(storage: Storage, base: string, text: string, opts: Options = {}): Result<ImportReport> {
  const plan = planImport(storage, base, text, opts);
  return plan.ok ? { ok: true, value: plan.value.report } : plan;
}
function apply(storage: Storage, base: string, changes: Change[]): Result<void> {
  try {
    const changed = changes
      .map((x) => ({ ...x, previous: storage.getItem(x.key) }))
      .filter((x) => x.previous !== x.value);
    for (const page of new Set(changed.map((x) => x.page)))
      storage.setItem(revisionKey(pathOf(page, base)), `${Date.now()}:${Math.random()}`);
    const written: typeof changed = [];
    try {
      for (const change of changed) {
        if (change.value === null) storage.removeItem(change.key);
        else storage.setItem(change.key, change.value);
        written.push(change);
      }
    } catch (e) {
      let restored = true;
      for (const change of written.reverse()) {
        try {
          if (storage.getItem(change.key) !== change.value) {
            restored = false;
            continue;
          }
          if (change.previous === null) storage.removeItem(change.key);
          else storage.setItem(change.key, change.previous);
        } catch {
          restored = false;
        }
      }
      return { ok: false, reason: restored ? failure(e) : 'rollback' };
    }
    return { ok: true, value: undefined };
  } catch (e) {
    return { ok: false, reason: failure(e) };
  }
}
/** 下調べと同じ集計で保存する。 */
export function importSaved(storage: Storage, base: string, text: string, opts: Options = {}): Result<ImportReport> {
  const plan = planImport(storage, base, text, opts);
  if (!plan.ok) return plan;
  const result = apply(storage, base, plan.value.changes);
  return result.ok ? { ok: true, value: plan.value.report } : result;
}
/** 全体、または指定ページを消す。全体のときだけ配色も消す。 */
export function deleteSaved(storage: Storage, base: string, opts: Options = {}): Result<void> {
  if (!optionsValid(base, opts)) return { ok: false, reason: 'argument' };
  try {
    const ids = opts.pages ?? [...idsInStorage(storage, base)];
    const changes: Change[] = [];
    for (const id of ids) {
      changes.push({ key: `settings:${pathOf(id, base)}`, value: null, page: id });
      for (const [key, owner] of Object.entries(EXTRA_KEYS))
        if (owner === id) changes.push({ key, value: null, page: id });
    }
    if (!opts.pages) changes.push({ key: 'theme', value: null, page: 'index' });
    return apply(storage, base, changes);
  } catch (e) {
    return { ok: false, reason: failure(e) };
  }
}
