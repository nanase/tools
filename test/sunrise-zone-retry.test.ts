/**
 * 地点の時間帯を引くデータの読み直し（tools/sunrise/tz.ts の lookupZone）。Safari は失敗した import() を覚えて取り直せないので、
 * import() が失敗したら Worker（tools/sunrise/tz-worker.ts）に引かせる
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeWorker, serveSelf, stubFakeWorker } from './helpers/fake-worker';

const tick = () => new Promise((r) => setTimeout(r));

/** tz-lookup の import() が失敗する状態で tz.ts を読み込む */
async function open() {
  vi.resetModules();
  vi.doMock('@photostructure/tz-lookup', () => {
    throw new Error('Importing a module script failed.');
  });
  stubFakeWorker();
  return import('../src/tools/sunrise/tz');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock('@photostructure/tz-lookup');
  vi.resetModules();
});

describe('時間帯のデータの読み直し', () => {
  it('import() が失敗したら Worker に引かせる', async () => {
    const { lookupZone } = await open(),
      p = lookupZone(-33.87, 151.21);
    await tick();
    expect(FakeWorker.all).toHaveLength(1);
    expect(FakeWorker.all[0].url?.pathname).toMatch(/tz-worker\.ts$/);
    expect(FakeWorker.all[0].asked).toEqual([[-33.87, 151.21]]);
    FakeWorker.all[0].reply({ ok: true, data: 'Australia/Sydney' });
    await expect(p).resolves.toBe('Australia/Sydney');
    expect(FakeWorker.all[0].terminated).toBe(true);
  });

  it('Worker でも引けなければ null（経度から割り出した差を使う）で、次の呼び出しでまた Worker に頼む', async () => {
    const { lookupZone } = await open(),
      a = lookupZone(40.7128, -74.006);
    await tick();
    FakeWorker.all[0].fail();
    await expect(a).resolves.toBeNull();
    const b = lookupZone(40.7128, -74.006);
    await tick();
    expect(FakeWorker.all).toHaveLength(2);
    FakeWorker.all[1].reply({ ok: true, data: 'America/New_York' });
    await expect(b).resolves.toBe('America/New_York');
  });

  it('Worker を作れなければ null', async () => {
    const { lookupZone } = await open();
    vi.stubGlobal('Worker', undefined);
    await expect(lookupZone(35.6895, 139.6917)).resolves.toBeNull();
  });

  it('読めたら Worker を作らない。引く式が例外なら null で、Worker は作らない', async () => {
    vi.resetModules();
    vi.doUnmock('@photostructure/tz-lookup');
    stubFakeWorker();
    const { lookupZone } = await import('../src/tools/sunrise/tz');
    expect(await lookupZone(40.7128, -74.006)).toBe('America/New_York');
    expect(await lookupZone(Number.NaN, 0)).toBeNull();
    expect(FakeWorker.all).toHaveLength(0);
  });
});

describe('時間帯の Worker', () => {
  it('ページと同じ時間帯を返す', async () => {
    vi.resetModules();
    const ask = serveSelf<[number, number]>();
    await import('../src/tools/sunrise/tz-worker');
    const lookup = (lat: number, lon: number) => ask([lat, lon]);
    expect(await lookup(-33.87, 151.21)).toEqual({ ok: true, data: 'Australia/Sydney' });
    expect(await lookup(Number.NaN, 0)).toEqual({ ok: false });
  });
});
