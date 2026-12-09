import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cached, download, fetchText, writeAtomic } from '../../scripts/lib/cache';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'nanase-tools-test-cache-'));
});
afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

const respond = (body: string, status = 200) => vi.fn(async () => new Response(body, { status }));

describe('fetchText', () => {
  it('成功の応答の本文を返す', async () => {
    vi.stubGlobal('fetch', respond('本文'));
    expect(await fetchText('https://example.test/a')).toBe('本文');
  });

  it('失敗の応答は URL と状態を添えて例外にする', async () => {
    vi.stubGlobal('fetch', respond('Service Unavailable', 503));
    await expect(fetchText('https://example.test/a')).rejects.toThrow('https://example.test/a: 503');
  });
});

describe('cached', () => {
  it('失敗の応答を置き場に残さず、次の実行で取り直す', async () => {
    const path = join(dir, 'mb.txt');
    vi.stubGlobal('fetch', respond('Service Unavailable', 503));
    await expect(cached(path, () => fetchText('https://example.test/mb'))).rejects.toThrow('503');
    expect(existsSync(path)).toBe(false);
    expect(readdirSync(dir)).toEqual([]);

    vi.stubGlobal('fetch', respond('取れた'));
    expect(await cached(path, () => fetchText('https://example.test/mb'))).toBe('取れた');
    expect(readFileSync(path, 'utf8')).toBe('取れた');
  });

  it('あるファイルは取りに行かず読む', async () => {
    const path = join(dir, 'wiki.txt');
    writeFileSync(path, '前の');
    const fetchMock = respond('新しい');
    vi.stubGlobal('fetch', fetchMock);
    expect(await cached(path, () => fetchText('https://example.test/w'))).toBe('前の');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('download', () => {
  it('失敗の応答は保存しない', async () => {
    const path = join(dir, 'a.bin');
    vi.stubGlobal('fetch', respond('Not Found', 404));
    await expect(download('https://example.test/a.bin', path)).rejects.toThrow('https://example.test/a.bin: 404');
    expect(readdirSync(dir)).toEqual([]);
  });

  it('成功の応答をバイト列のまま保存する', async () => {
    const path = join(dir, 'a.bin');
    vi.stubGlobal('fetch', respond('abc'));
    expect(await download('https://example.test/a.bin', path)).toBe(path);
    expect(readFileSync(path, 'utf8')).toBe('abc');
    expect(readdirSync(dir)).toEqual(['a.bin']);
  });
});

describe('writeAtomic', () => {
  it('書き終えたファイルだけが path に現れ、一時ファイルは残らない', () => {
    const path = join(dir, 'x.json');
    writeAtomic(path, '[1,2]');
    expect(readFileSync(path, 'utf8')).toBe('[1,2]');
    expect(readdirSync(dir)).toEqual(['x.json']);
  });

  it('書き込みが失敗しても、すでにあるファイルを壊さず一時ファイルも残さない', () => {
    const path = join(dir, 'x.json');
    writeFileSync(path, '前の');
    // 書く先のディレクトリがないと失敗する（書き込みの途中の失敗の代わり）
    expect(() => writeAtomic(join(dir, 'no-such-dir', 'x.json'), '新しい')).toThrow();
    expect(readFileSync(path, 'utf8')).toBe('前の');
    expect(readdirSync(dir)).toEqual(['x.json']);
  });
});
