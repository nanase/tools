import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  deleteSaved,
  exportSaved,
  importSaved,
  listSaved,
  MAX_SAVED_BYTES,
  previewSaved,
  type Result,
} from '../../src/lib/ui/saved-data';
import { sampleSong } from '../../src/tools/chord-progression/samples';
import { toFile } from '../../src/tools/chord-progression/song';
import { pack, preset } from '../../src/tools/music-box/work';
import { initial, save } from '../../src/tools/rhythm-machine/song';

class Memory implements Storage {
  readonly values = new Map<string, string>();
  get length(): number {
    return this.values.size;
  }
  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }
  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.values.set(key, String(value));
  }
  removeItem(key: string): void {
    this.values.delete(key);
  }
  clear(): void {
    this.values.clear();
  }
}
const ok = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(result.reason);
  return result.value;
};
const file = (pages: object, theme?: string) => JSON.stringify({ version: 1, pages, ...(theme ? { theme } : {}) });
const music = (name: string, rev = 24) => ({ name, work: { ...pack(preset('')), rev } });

describe('保存内容', () => {
  it('保存の一覧と全体の書き出しを BASE に依存せず戻す', () => {
    const a = new Memory(),
      b = new Memory();
    a.setItem('settings:/tools/', '{"c:view":"card"}');
    a.setItem('settings:/tools/timer555/', '{"p:r1":1}');
    a.setItem('theme', 'dark');
    a.setItem('lap:view', 'all');
    a.setItem('chord-progression:saved2', JSON.stringify([{ name: '進行', at: 1, file: toFile(sampleSong('canon')) }]));
    a.setItem('music-box:mine', JSON.stringify([music('曲')]));
    a.setItem('rhythm-machine:mine', JSON.stringify([{ name: 'リズム', song: save(initial(0)) }]));
    a.setItem('saved-data:revision:/tools/', 'marker');
    const inventory = ok(listSaved(a, '/tools/'));
    expect(inventory.theme).toBe(true);
    expect(inventory.pages.find((p) => p.id === 'music-box')?.songs).toBe(1);
    const exported = ok(exportSaved(a, '/tools/'));
    expect(exported.skipped).toEqual([]);
    expect(JSON.stringify(exported.file)).not.toContain('revision:');
    const report = ok(importSaved(b, '/', JSON.stringify(exported.file)));
    expect(report.settingsImported).toBe(3);
    expect(report.songsAdded).toEqual({ 'chord-progression:saved2': 1, 'music-box:mine': 1, 'rhythm-machine:mine': 1 });
    expect(b.getItem('settings:/')).toBe('{"c:view":"card"}');
    expect(b.getItem('settings:/timer555/')).toBe('{"p:r1":1}');
    expect(b.getItem('theme')).toBe('dark');
    expect(b.getItem('lap:view')).toBe('all');
  });
  it('壊れた設定や曲だけを飛ばし、正常な残りを移す', () => {
    const a = new Memory(),
      b = new Memory();
    a.setItem('settings:/tools/broken/', '{bad');
    a.setItem('settings:/tools/good/', '{"x":1}');
    a.setItem('music-box:mine', JSON.stringify([music('正常'), { name: '異常', work: null }, music('もう一つ', 25)]));
    const exported = ok(exportSaved(a, '/tools/'));
    expect(exported.skipped).toHaveLength(2);
    const input = file({
      good: { settings: { x: 1 } },
      broken: { settings: [] },
      'music-box': {
        extra: { 'music-box:mine': [music('正常'), { name: '異常', work: null }, music('もう一つ', 25)] },
      },
    });
    const before = ok(previewSaved(b, '/', input));
    expect(b.length).toBe(0);
    const after = ok(importSaved(b, '/', input));
    expect(after).toEqual(before);
    expect(after.skippedPages).toBe(1);
    expect(after.songsAdded['music-box:mine']).toBe(2);
    expect(JSON.parse(b.getItem('music-box:mine') ?? '')).toHaveLength(2);
    expect(b.getItem('settings:/good/')).toBe('{"x":1}');
  });
  it('既存の一覧に壊れた曲があっても残りの曲を足し、元の値は残す', () => {
    const s = new Memory();
    s.setItem('music-box:mine', JSON.stringify([music('既存'), null]));
    const input = file({ 'music-box': { extra: { 'music-box:mine': [music('新規', 25)] } } });
    const preview = ok(previewSaved(s, '/', input));
    expect(preview.pages['music-box']).toMatchObject({ added: 1, skipped: 1 });
    expect(ok(importSaved(s, '/', input))).toEqual(preview);
    expect(JSON.parse(s.getItem('music-box:mine') ?? '[]')).toEqual([music('既存'), null, music('新規', 25)]);
  });
  it('上書きと維持を選び、曲の重複・同名・上限を数える', () => {
    const s = new Memory();
    const current = Array.from({ length: 19 }, (_, i) => music(`曲${i}`, 20 + i));
    s.setItem('settings:/music-box/', '{"a":2}');
    s.setItem('music-box:mine', JSON.stringify(current));
    const data = file({
      'music-box': {
        settings: { a: 1 },
        extra: { 'music-box:mine': [current[0], music('曲1', 50), music('新規', 51)] },
      },
    });
    const before = ok(previewSaved(s, '/', data));
    expect(before.pages['music-box']).toEqual({ settings: true, overwrite: true, added: 1, duplicate: 1, skipped: 1 });
    expect(before.songsAdded['music-box:mine']).toBe(1);
    expect(before.skipped.filter((x) => x.reason === 'limit')).toHaveLength(1);
    expect(ok(importSaved(s, '/', data))).toEqual(before);
    expect(s.getItem('settings:/music-box/')).toBe('{"a":1}');
    const saved = JSON.parse(s.getItem('music-box:mine') ?? '[]');
    expect(saved).toHaveLength(20);
    expect(saved[19].name).toBe('曲1 (2)');
    const keep = ok(importSaved(s, '/', data, { mode: 'keep' }));
    expect(keep.pages['music-box'].overwrite).toBe(false);
    expect(keep.duplicates).toBe(2);
    expect(s.getItem('settings:/music-box/')).toBe('{"a":1}');
  });
  it('複数ページの選択では配色を含めず、すべての削除では配色も消す', () => {
    const a = new Memory(),
      b = new Memory();
    a.setItem('theme', 'dark');
    a.setItem('settings:/tools/a/', '{"x":1}');
    a.setItem('settings:/tools/b/', '{"x":2}');
    const selected = ok(exportSaved(a, '/tools/', { pages: ['a', 'b'], knownIds: new Set(['a', 'b']) }));
    expect(selected.file.theme).toBeUndefined();
    b.setItem('theme', 'light');
    ok(importSaved(b, '/', JSON.stringify(selected.file), { pages: ['a'] }));
    expect(b.getItem('theme')).toBe('light');
    expect(b.getItem('settings:/b/')).toBeNull();
    ok(deleteSaved(a, '/tools/', { pages: ['a', 'b'] }));
    expect(a.getItem('theme')).toBe('dark');
    expect(a.getItem('settings:/tools/a/')).toBeNull();
    ok(deleteSaved(a, '/tools/'));
    expect(a.getItem('theme')).toBeNull();
  });
  it('未知の ID やキーを飛ばし、版・全体の形・サイズは種類付きで断る', () => {
    const s = new Memory();
    const result = ok(
      importSaved(
        s,
        '/',
        file({ unknown: { settings: { x: 1 } }, good: { settings: { x: 2 }, extra: { secret: 'x' } } }),
        { knownIds: new Set(['good']) },
      ),
    );
    expect(result.skippedPages).toBe(1);
    expect(s.getItem('settings:/unknown/')).toBeNull();
    expect(s.getItem('settings:/good/')).toBe('{"x":2}');
    expect(previewSaved(s, '/', '{bad')).toEqual({ ok: false, reason: 'file' });
    expect(previewSaved(s, '/', '{"version":2,"pages":{}}')).toEqual({ ok: false, reason: 'file' });
    expect(previewSaved(s, '/', 'x'.repeat(MAX_SAVED_BYTES + 1))).toEqual({ ok: false, reason: 'size' });
  });
  it('曲だけ・配色のないファイルは既存の設定と配色を消さない', () => {
    const s = new Memory();
    s.setItem('theme', 'dark');
    s.setItem('settings:/music-box/', '{"volume":1}');
    s.setItem('lap:view', 'all');
    ok(importSaved(s, '/', file({ 'music-box': { extra: { 'music-box:mine': [music('曲')] } }, laplace: {} })));
    expect(s.getItem('settings:/music-box/')).toBe('{"volume":1}');
    expect(s.getItem('theme')).toBe('dark');
    expect(s.getItem('lap:view')).toBe('all');
  });
  it('章の表示はページの設定として数え、通常の設定と二重に数えない', () => {
    const s = new Memory();
    s.setItem('lap:view', 'one');
    const data = file({
      laplace: { settings: { a: 1 }, extra: { 'lap:view': 'all' } },
      'z-transform': { extra: { 'zt:view': 'all' } },
    });
    const preview = ok(previewSaved(s, '/', data));
    expect(preview.settingsImported).toBe(2);
    expect(preview.pages.laplace).toMatchObject({ settings: true, overwrite: true });
    expect(preview.pages['z-transform']).toMatchObject({ settings: true, overwrite: false });
    expect(ok(importSaved(s, '/', data))).toEqual(preview);
    expect(s.getItem('lap:view')).toBe('all');
    expect(s.getItem('zt:view')).toBe('all');
  });
  it('壊れた一覧のバックアップは既存の内容を残し、書き出しと削除には含める', () => {
    const s = new Memory();
    s.setItem('rhythm-machine:mine-broken', '既存');
    ok(importSaved(s, '/', file({ 'rhythm-machine': { extra: { 'rhythm-machine:mine-broken': '別の値' } } })));
    expect(s.getItem('rhythm-machine:mine-broken')).toBe('既存');
    expect(ok(exportSaved(s, '/')).file.pages['rhythm-machine'].extra?.['rhythm-machine:mine-broken']).toBe('既存');
    ok(deleteSaved(s, '/'));
    expect(s.getItem('rhythm-machine:mine-broken')).toBeNull();
  });
  it('すべての削除は一覧からなくなったページも消す', () => {
    const s = new Memory();
    s.setItem('settings:/tools/old-page/', '{"v":1}');
    ok(deleteSaved(s, '/tools/', { knownIds: new Set(['new-page']) }));
    expect(s.getItem('settings:/tools/old-page/')).toBeNull();
  });
  it('2 MiB を超える保存曲を書き出して読み込める', () => {
    const a = new Memory(),
      b = new Memory();
    const song = { name: '大きい', work: { text: 'あ'.repeat(1024 * 1024) } };
    a.setItem('music-box:mine', JSON.stringify([song]));
    const output = ok(exportSaved(a, '/'));
    expect(new TextEncoder().encode(JSON.stringify(output.file)).length).toBeGreaterThan(2 * 1024 * 1024);
    const report = ok(importSaved(b, '/', JSON.stringify(output.file)));
    expect(report.songsAdded['music-box:mine']).toBe(1);
    expect(JSON.parse(b.getItem('music-box:mine') ?? '[]')).toEqual([song]);
  });
  it('容量不足では途中の書き込みを戻し、種類を返す', () => {
    const s = new Memory();
    s.setItem('settings:/', '{"x":0}');
    const original = s.setItem.bind(s);
    vi.spyOn(s, 'setItem').mockImplementation((key, value) => {
      if (key === 'settings:/timer555/') throw new DOMException('full', 'QuotaExceededError');
      original(key, value);
    });
    expect(importSaved(s, '/', file({ index: { settings: { x: 1 } }, timer555: { settings: { x: 2 } } }))).toEqual({
      ok: false,
      reason: 'capacity',
    });
    expect(s.getItem('settings:/')).toBe('{"x":0}');
  });
  it('保存処理を持つファイルが増えたら一覧の見直しを求める', () => {
    const walk = (dir: URL): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const url = new URL(`${e.name}${e.isDirectory() ? '/' : ''}`, dir);
        return e.isDirectory()
          ? walk(url)
          : /\.(ts|astro)$/.test(e.name) && /\blocalStorage\b/.test(readFileSync(url, 'utf8'))
            ? [url.pathname.split('/src/')[1]]
            : [];
      });
    expect(walk(new URL('../../src/', import.meta.url)).sort()).toEqual(
      [
        'layouts/SiteLayout.astro',
        'lib/page/chapter-page.ts',
        'lib/page/site.ts',
        'lib/ui/saved-data.ts',
        'lib/ui/store.ts',
        'pages/index.astro',
        'scripts/settings.ts',
        'tools/chord-progression/library.ts',
        'tools/music-box/mine.ts',
        'tools/rhythm-machine/mine.ts',
      ].sort(),
    );
  });
  it('直接読む保存キーと章のキーが変われば一覧の見直しを求める', () => {
    const root = new URL('../../src/', import.meta.url);
    const allowed: Record<string, string[]> = {
      'layouts/SiteLayout.astro': ["'theme'", "'settings:'+location.pathname"],
      'pages/index.astro': ["'settings:'+location.pathname"],
      'lib/page/chapter-page.ts': ['o.key'],
      'lib/page/site.ts': ['KEY'],
      'lib/ui/store.ts': ['KEY', 'revisionKey(location.pathname'],
      'tools/chord-progression/library.ts': ['SAVE_KEY'],
      'tools/music-box/mine.ts': ['MINE_STORE'],
      'tools/rhythm-machine/mine.ts': ['MINE_STORE', 'MINE_BROKEN'],
    };
    for (const [path, keys] of Object.entries(allowed)) {
      const source = readFileSync(new URL(path, root), 'utf8');
      const found = [...source.matchAll(/localStorage\.(?:getItem|setItem|removeItem)\(\s*([^,)]+)/g)].map((m) =>
        m[1].trim(),
      );
      expect([...new Set(found)].sort(), path).toEqual(keys.sort());
    }
    for (const [path, values] of Object.entries({
      'lib/page/site.ts': ["const KEY = 'theme'"],
      'tools/chord-progression/library.ts': ["const SAVE_KEY = 'chord-progression:saved2'"],
      'tools/music-box/mine.ts': ["const MINE_STORE = 'music-box:mine'"],
      'tools/rhythm-machine/mine.ts': [
        "const MINE_STORE = 'rhythm-machine:mine'",
        "const MINE_BROKEN = 'rhythm-machine:mine-broken'",
      ],
      'tools/laplace/client.ts': ["key: 'lap:view'"],
      'tools/z-transform/client.ts': ["key: 'zt:view'"],
    })) {
      const source = readFileSync(new URL(path, root), 'utf8');
      for (const value of values) expect(source, path).toContain(value);
    }
  });
  it('入れ子の深い設定と長い配列も書き出して戻す', () => {
    const a = new Memory(),
      b = new Memory();
    let nest: unknown = [];
    for (let i = 0; i < 60; i++) nest = [{ body: nest }];
    const value = JSON.stringify({ 'bp:docs': nest, long: Array.from({ length: 20000 }, (_, i) => i) });
    a.setItem('settings:/tools/block-program/', value);
    const out = ok(exportSaved(a, '/tools/'));
    expect(out.skipped).toEqual([]);
    ok(importSaved(b, '/tools/', JSON.stringify(out.file)));
    expect(b.getItem('settings:/tools/block-program/')).toBe(value);
  });
});
