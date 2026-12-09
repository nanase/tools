import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadLand } from '../../src/lib/geo/land';
import { fetchBytes, fetchJson } from '../../src/lib/page/data';
import { loadRingTable } from '../../src/lib/planet/bodies/saturn/ring-table';

const reply = (body: BodyInit, status = 200) => new Response(body, { status });

describe('ページのデータの取得', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('同じ URL は 1 回だけ取り、結果を使い回す', async () => {
    const f = vi.fn(async () => reply('[[1,2]]'));
    vi.stubGlobal('fetch', f);
    const [a, b] = await Promise.all([fetchJson('/once.json'), fetchJson('/once.json')]);
    expect(a).toBe(b);
    expect(await fetchJson('/once.json')).toBe(a);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('応答が失敗なら例外にし、次は取り直す', async () => {
    const f = vi.fn(async () => reply('<html>', 404));
    vi.stubGlobal('fetch', f);
    await expect(fetchBytes('/retry.bin')).rejects.toThrow('/retry.bin: 404');
    f.mockImplementation(async () => reply(new Uint8Array([1, 2, 3, 4])));
    expect([...(await fetchBytes('/retry.bin'))]).toEqual([1, 2, 3, 4]);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('陸地と環の表は、サイトの base からの決まったファイルを読む', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (u: string) => {
      urls.push(u);
      return reply(u.endsWith('.json') ? '[]' : new Uint8Array(4));
    });
    await loadLand('/b/');
    await loadLand('/b/', '50');
    expect((await loadRingTable('/b/')).length).toBe(4);
    expect(urls).toEqual(['/b/solar-eclipse/land110.json', '/b/solar-eclipse/land50.json', '/b/saturn/rings.bin']);
  });
});
