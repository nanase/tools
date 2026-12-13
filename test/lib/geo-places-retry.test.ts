/**
 * 観測地の地名の一覧を読み直す手順（lib/geo/site.ts の loadPlaces）。Safari は失敗した import() を覚えて取り直せないので、
 * import() が失敗したら Worker（lib/geo/places-worker.ts）に読ませる
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeWorker, serveSelf, stubFakeWorker } from '../helpers/fake-worker';

const ROWS = [['東京', 'とうきょう', '', 35.6895, 139.6917, '']];
const tick = () => new Promise((r) => setTimeout(r));

/** places.json の import() が失敗する状態で site.ts を読み込む */
async function open() {
  vi.resetModules();
  vi.doMock('../../src/lib/geo/places.json', () => {
    throw new Error('Importing a module script failed.');
  });
  stubFakeWorker();
  return import('../../src/lib/geo/site');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock('../../src/lib/geo/places.json');
  vi.resetModules();
});

describe('地名の一覧の読み直し', () => {
  it('import() が失敗したら Worker に読ませ、読んだ一覧を覚える', async () => {
    const site = await open(),
      p = site.loadPlaces();
    await tick();
    expect(FakeWorker.all).toHaveLength(1);
    expect(FakeWorker.all[0].url?.pathname).toMatch(/places-worker\.ts$/);
    FakeWorker.all[0].reply({ ok: true, data: ROWS });
    await expect(p).resolves.toBe(ROWS);
    expect(FakeWorker.all[0].terminated).toBe(true);
    await expect(site.loadPlaces()).resolves.toBe(ROWS);
    expect(FakeWorker.all).toHaveLength(1);
  });

  it('読み込み中の呼び出しは 1 つの Worker を待つ', async () => {
    const site = await open(),
      a = site.loadPlaces(),
      b = site.loadPlaces();
    await tick();
    expect(FakeWorker.all).toHaveLength(1);
    FakeWorker.all[0].reply({ ok: true, data: ROWS });
    await expect(Promise.all([a, b])).resolves.toEqual([ROWS, ROWS]);
  });

  it('Worker でも読めなかったら拒否し、失敗は覚えずに次の呼び出しで読み直す', async () => {
    const site = await open(),
      a = site.loadPlaces();
    await tick();
    FakeWorker.all[0].fail();
    await expect(a).rejects.toThrow();
    const b = site.loadPlaces();
    await tick();
    expect(FakeWorker.all).toHaveLength(2);
    FakeWorker.all[1].reply({ ok: true, data: ROWS });
    await expect(b).resolves.toBe(ROWS);
  });

  it('読めたら Worker を作らない', async () => {
    vi.resetModules();
    stubFakeWorker();
    const site = await import('../../src/lib/geo/site');
    expect((await site.loadPlaces()).length).toBeGreaterThan(100);
    expect(FakeWorker.all).toHaveLength(0);
  });
});

describe('地名の一覧の Worker', () => {
  it('ページと同じ一覧を返す', async () => {
    vi.resetModules();
    const ask = serveSelf<null>();
    await import('../../src/lib/geo/places-worker');
    const reply = await ask(null);
    expect(reply).toEqual({ ok: true, data: (await import('../../src/lib/geo/places.json')).default });
  });
});
