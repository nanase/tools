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
import { readMine as readBox } from '../../src/tools/music-box/mine';
import { pack, preset } from '../../src/tools/music-box/work';
import { readMine as readRhythm } from '../../src/tools/rhythm-machine/mine';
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
/** 容量に上限のある保存領域。キーと値の文字数の合計が max を超える書き込みを断る */
class Full extends Memory {
  constructor(readonly max: number) {
    super();
  }
  override setItem(key: string, value: string): void {
    let n = key.length + value.length;
    for (const [k, v] of this.values) if (k !== key) n += k.length + v.length;
    if (n > this.max) throw new DOMException('full', 'QuotaExceededError');
    super.setItem(key, value);
  }
}
const ok = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(result.reason);
  return result.value;
};
const file = (pages: object, theme?: string) => JSON.stringify({ version: 1, pages, ...(theme ? { theme } : {}) });
const MARK = 'saved-data:revision:';
const rhythm = (name: string, bpm: number) => ({ name, song: { ...save(initial(0)), bpm } });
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
    expect(preview.pages['music-box']).toMatchObject({ added: 1, skipped: 0 });
    expect(preview.skipped).toEqual([]);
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
  it('下の階層のページを、元のページとは別の 1 ページとして扱う', () => {
    const a = new Memory(),
      b = new Memory(),
      knownIds = new Set(['piano', 'piano/versions']);
    const fill = () => {
      a.setItem('settings:/piano/', '{"x":1}');
      a.setItem('settings:/piano/versions/', '{"ver":"v3"}');
    };
    fill();
    expect(ok(listSaved(a, '/', knownIds)).pages.map((p) => p.id)).toEqual(['piano', 'piano/versions']);
    const one = ok(exportSaved(a, '/', { pages: ['piano/versions'], knownIds }));
    expect(one.file.pages).toEqual({ 'piano/versions': { settings: { ver: 'v3' } } });
    expect(ok(importSaved(b, '/', JSON.stringify(one.file), { knownIds })).settingsImported).toBe(1);
    expect(b.getItem('settings:/piano/versions/')).toBe('{"ver":"v3"}');
    expect(b.getItem('settings:/piano/')).toBeNull();
    /* 片方を消しても、もう片方は残る。すべての削除では両方が消える */
    ok(deleteSaved(a, '/', { pages: ['piano'], knownIds }));
    expect(a.getItem('settings:/piano/')).toBeNull();
    expect(a.getItem('settings:/piano/versions/')).toBe('{"ver":"v3"}');
    fill();
    ok(deleteSaved(a, '/'));
    expect(a.getItem('settings:/piano/')).toBeNull();
    expect(a.getItem('settings:/piano/versions/')).toBeNull();
  });
  it.each(['/piano', 'piano/', 'piano//versions', '../piano', 'piano/../x'])(
    '%s はページの id として受け付けない',
    (id) => {
      const s = new Memory();
      expect(ok(importSaved(s, '/', file({ [id]: { settings: { x: 1 } } }))).skippedPages).toBe(1);
      expect(s.length).toBe(0);
    },
  );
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
        'lib/ui/old-site-transfer.ts',
        'lib/ui/saved-data.ts',
        'lib/ui/store.ts',
        'pages/index.astro',
        'pages/one-wire.astro',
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
      'pages/one-wire.astro': ["'settings:'+location.pathname"],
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
  it('保存領域が満杯でも削除し、開いているページへの目印も残す', () => {
    const s = new Full(1000);
    s.setItem('theme', 'dark');
    s.setItem('settings:/tools/a/', JSON.stringify({ x: 'あ'.repeat(300) }));
    s.setItem('settings:/tools/b/', '{"x":1}');
    s.setItem('fill', '');
    s.setItem('fill', 'x'.repeat(1000 - [...s.values].reduce((n, [k, v]) => n + k.length + v.length, 0)));
    const other = s.getItem('settings:/tools/b/');
    ok(deleteSaved(s, '/tools/', { pages: ['a'] }));
    expect(s.getItem('settings:/tools/a/')).toBeNull();
    expect(s.getItem('settings:/tools/b/')).toBe(other);
    expect(s.getItem(`${MARK}/tools/a/`)).not.toBeNull();
    expect(s.getItem(`${MARK}/tools/b/`)).toBeNull();
    ok(deleteSaved(s, '/tools/'));
    expect(listSaved(s, '/tools/')).toEqual({ ok: true, value: { pages: [], theme: false, skipped: [] } });
  });
  it('消しても目印を書く空きができないときも、削除は成功する', () => {
    const s = new Full(30);
    s.setItem('settings:/tools/b/', '{"x":1}');
    ok(deleteSaved(s, '/tools/', { pages: ['b'] }));
    expect(s.length).toBe(0);
  });
  it('途中で失敗したら目印も元に戻し、変わっていないページに知らせを出さない', () => {
    for (const max of [100, 240]) {
      const s = new Full(max);
      s.setItem('settings:/a/', '{"x":0}');
      s.setItem(`${MARK}/a/`, '前の目印');
      const before = [...s.values];
      const input = file({ a: { settings: { x: 1 } }, b: { settings: { x: 'y'.repeat(300) } } });
      expect(importSaved(s, '/', input)).toEqual({ ok: false, reason: 'capacity' });
      expect([...s.values].sort()).toEqual(before.sort());
    }
  });
  it('絵文字を含む同じ名前の曲に別名を付け、ページが読み込んでも消えない', () => {
    const s = new Memory(),
      name = '🎵🎶🥁🎸🎹🎺🎻🪘';
    s.setItem('rhythm-machine:mine', JSON.stringify([rhythm(name, 100)]));
    const input = file({
      'rhythm-machine': {
        extra: { 'rhythm-machine:mine': [101, 102, 103].map((bpm) => rhythm(name, bpm)) },
      },
    });
    expect(ok(importSaved(s, '/', input)).songsAdded['rhythm-machine:mine']).toBe(3);
    const saved = JSON.parse(s.getItem('rhythm-machine:mine') ?? '[]'),
      read = readRhythm(saved);
    expect(read).toHaveLength(4);
    expect(read.map((x) => x.name)).toEqual(saved.map((x: { name: string }) => x.name));
    for (const x of read) expect(x.name).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
  it('中身が同じで名前の違う曲は、往復しても両方残る', () => {
    const a = new Memory(),
      b = new Memory();
    a.setItem('music-box:mine', JSON.stringify([music('朝'), music('夜')]));
    const out = JSON.stringify(ok(exportSaved(a, '/')).file);
    expect(ok(importSaved(b, '/', out))).toMatchObject({ duplicates: 0, songsAdded: { 'music-box:mine': 2 } });
    expect(JSON.parse(b.getItem('music-box:mine') ?? '[]')).toEqual([music('朝'), music('夜')]);
    expect(ok(importSaved(b, '/', out)).duplicates).toBe(2);
    expect(readBox(JSON.parse(b.getItem('music-box:mine') ?? '[]'))).toHaveLength(2);
  });
  it('編集中の内容と開いている曲を、別名や既存の曲に合わせる', () => {
    const s = new Memory();
    const current = [
      music('朝', 20),
      music('夜', 21),
      ...Array.from({ length: 17 }, (_, i) => music(`曲${i}`, 30 + i)),
    ];
    s.setItem('music-box:mine', JSON.stringify(current));
    const input = file({
      'music-box': {
        settings: { song: 'm:朝', edits: { elise: 1, 'm:朝': 2, 'm:昼': 3, 'm:曲0': 4 }, 'p:vol': 5 },
        /* 朝は中身が違うので別名、昼は既存の夜と同じ、曲0 は上限で足せない */
        extra: { 'music-box:mine': [music('朝', 22), music('昼', 21), music('曲0', 60)] },
      },
    });
    expect(ok(importSaved(s, '/', input)).pages['music-box']).toMatchObject({ added: 1, duplicate: 1, skipped: 1 });
    expect(JSON.parse(s.getItem('settings:/music-box/') ?? '{}')).toEqual({
      song: 'm:朝 (2)',
      edits: { elise: 1, 'm:朝 (2)': 2, 'm:夜': 3 },
      'p:vol': 5,
    });
  });
  it('コード進行とリズムマシンの編集中の曲名も、付けた別名に合わせる', () => {
    const s = new Memory(),
      canon = toFile(sampleSong('canon'));
    s.setItem('chord-progression:saved2', JSON.stringify([{ name: '曲', at: 1, file: { ...canon, bpm: 1 } }]));
    s.setItem('rhythm-machine:mine', JSON.stringify([rhythm('曲', 100)]));
    const input = file({
      'chord-progression': {
        settings: { song2: { name: '曲', x: 1 } },
        extra: { 'chord-progression:saved2': [{ name: '曲', at: 2, file: canon }] },
      },
      'rhythm-machine': {
        settings: { song: { title: '曲', x: 1 } },
        extra: { 'rhythm-machine:mine': [rhythm('曲', 101)] },
      },
    });
    ok(importSaved(s, '/', input));
    expect(JSON.parse(s.getItem('settings:/chord-progression/') ?? '')).toEqual({ song2: { name: '曲 (2)', x: 1 } });
    expect(JSON.parse(s.getItem('settings:/rhythm-machine/') ?? '')).toEqual({ song: { title: '曲 (2)', x: 1 } });
  });
  it('開いている曲を足せなかったら名前を空にし、手元の同名の曲と結び付けない', () => {
    const canon = toFile(sampleSong('canon')),
      chord = (name: string, bpm: number) => ({ name, at: 1, file: { ...canon, bpm } }),
      read = (name: string, chords: unknown[], rhythms: unknown[]) => {
        const s = new Memory();
        s.setItem(
          'chord-progression:saved2',
          JSON.stringify(Array.from({ length: 50 }, (_, i) => chord(`曲${i}`, i + 1))),
        );
        s.setItem(
          'rhythm-machine:mine',
          JSON.stringify(Array.from({ length: 20 }, (_, i) => rhythm(`曲${i}`, 60 + i))),
        );
        const input = file({
          'chord-progression': {
            settings: { song2: { name, x: 1 } },
            extra: { 'chord-progression:saved2': chords },
          },
          'rhythm-machine': {
            settings: { song: { title: name, x: 1 } },
            extra: { 'rhythm-machine:mine': rhythms },
          },
        });
        ok(importSaved(s, '/', input));
        return [
          JSON.parse(s.getItem('settings:/chord-progression/') ?? '').song2,
          JSON.parse(s.getItem('settings:/rhythm-machine/') ?? '').song,
        ];
      };
    const none = [
      { name: '', x: 1 },
      { title: '', x: 1 },
    ];
    /* 上限で足せない */
    expect(read('曲0', [chord('曲0', 200)], [rhythm('曲0', 200)])).toEqual(none);
    /* ファイルの一覧になく、手元に同じ名前の曲がある */
    expect(read('曲0 ', [], [])).toEqual(none);
    /* まだ保存していない曲で、同じ名前の曲もない */
    expect(read('下書き', [], [])).toEqual([
      { name: '下書き', x: 1 },
      { title: '下書き', x: 1 },
    ]);
  });
  it('ファイルの曲の一覧にない曲の編集は、手元の同名の曲に付けない', () => {
    for (const extra of [{}, { extra: { 'music-box:mine': [music('昼', 25)] } }]) {
      const s = new Memory();
      s.setItem('music-box:mine', JSON.stringify([music('朝')]));
      const settings = { song: 'm:朝', edits: { elise: 1, 'm:朝': 2 }, a: 3 };
      ok(importSaved(s, '/', file({ 'music-box': { settings, ...extra } })));
      expect(JSON.parse(s.getItem('settings:/music-box/') ?? '')).toEqual({ edits: { elise: 1 }, a: 3 });
    }
  });
  it('ブラウザの一覧が壊れているときは、ファイルとは別の理由にして上書きしない', () => {
    const s = new Memory();
    s.setItem('music-box:mine', '{bad');
    const input = file({
      'music-box': { settings: { edits: { 'm:曲': 1 }, a: 1 }, extra: { 'music-box:mine': [music('曲')] } },
    });
    const report = ok(importSaved(s, '/', input));
    expect(report.skipped).toEqual([{ page: 'music-box', key: 'music-box:mine', reason: 'saved' }]);
    expect(report.pages['music-box']).toMatchObject({ settings: true, added: 0, skipped: 1 });
    expect(s.getItem('music-box:mine')).toBe('{bad');
    expect(s.getItem('settings:/music-box/')).toBe('{"a":1}');
  });
  it('曲だけを保存しているページは、設定のあるページに数えない', () => {
    const s = new Memory();
    s.setItem('music-box:mine', JSON.stringify([music('曲')]));
    s.setItem('settings:/timer555/', '{"a":1}');
    s.setItem('settings:/guitar/', '{bad');
    s.setItem('zt:view', 'all');
    expect(ok(listSaved(s, '/')).pages).toEqual([
      { id: 'guitar', settings: false, songs: 0 },
      { id: 'music-box', settings: false, songs: 1 },
      { id: 'timer555', settings: true, songs: 0 },
      { id: 'z-transform', settings: true, songs: 0 },
    ]);
  });
});
