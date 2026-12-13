/**
 * 地点の時間帯を引くデータの読み直し（tools/sunrise/tz.ts の lookupZone）。Safari は失敗した import() を覚えて取り直せないので、
 * import() が失敗したら Worker（tools/sunrise/tz-worker.ts）に引かせる
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { preventDefault: () => void }) => void) | null = null;
  asked: unknown[] = [];
  terminated = false;
  constructor(readonly url: URL) {
    FakeWorker.all.push(this);
  }
  postMessage(m: unknown): void {
    this.asked.push(m);
  }
  terminate(): void {
    this.terminated = true;
  }
}
const tick = () => new Promise((r) => setTimeout(r));

/** tz-lookup の import() が失敗する状態で tz.ts を読み込む */
async function open() {
  vi.resetModules();
  FakeWorker.all = [];
  vi.doMock('@photostructure/tz-lookup', () => {
    throw new Error('Importing a module script failed.');
  });
  vi.stubGlobal('Worker', FakeWorker);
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
    expect(FakeWorker.all[0].url.pathname).toMatch(/tz-worker\.ts$/);
    expect(FakeWorker.all[0].asked).toEqual([[-33.87, 151.21]]);
    FakeWorker.all[0].onmessage?.({ data: { ok: true, data: 'Australia/Sydney' } });
    await expect(p).resolves.toBe('Australia/Sydney');
    expect(FakeWorker.all[0].terminated).toBe(true);
  });

  it('Worker でも引けなければ null（経度から割り出した差を使う）で、次の呼び出しでまた Worker に頼む', async () => {
    const { lookupZone } = await open(),
      a = lookupZone(40.7128, -74.006);
    await tick();
    FakeWorker.all[0].onerror?.({ preventDefault: () => {} });
    await expect(a).resolves.toBeNull();
    const b = lookupZone(40.7128, -74.006);
    await tick();
    expect(FakeWorker.all).toHaveLength(2);
    FakeWorker.all[1].onmessage?.({ data: { ok: true, data: 'America/New_York' } });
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
    FakeWorker.all = [];
    vi.stubGlobal('Worker', FakeWorker);
    const { lookupZone } = await import('../src/tools/sunrise/tz');
    expect(await lookupZone(40.7128, -74.006)).toBe('America/New_York');
    expect(await lookupZone(Number.NaN, 0)).toBeNull();
    expect(FakeWorker.all).toHaveLength(0);
  });
});

describe('時間帯の Worker', () => {
  it('ページと同じ時間帯を返す', async () => {
    vi.resetModules();
    let done = (_: unknown) => {};
    const self = {
      onmessage: null as null | ((e: { data: [number, number] }) => void),
      postMessage: (m: unknown) => done(structuredClone(m)),
    };
    vi.stubGlobal('self', self);
    await import('../src/tools/sunrise/tz-worker');
    const ask = (lat: number, lon: number) =>
      new Promise((resolve) => {
        done = resolve;
        self.onmessage?.({ data: [lat, lon] });
      });
    expect(await ask(-33.87, 151.21)).toEqual({ ok: true, data: 'Australia/Sydney' });
    expect(await ask(Number.NaN, 0)).toEqual({ ok: false });
  });
});
