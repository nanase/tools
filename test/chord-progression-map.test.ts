/** コード進行の地図（map.ts）は、Node のテストから読めるように、import しただけではブラウザの API を呼ばない */
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
});

async function load() {
  vi.resetModules();
  return import('../src/tools/chord-progression/map');
}

describe('コード進行の地図の読み込み', () => {
  it('matchMedia の無い Node でも import できる', async () => {
    await expect(load()).resolves.toHaveProperty('MapView');
  });

  it('import しただけでは matchMedia を呼ばない', async () => {
    const mm = vi.fn();
    vi.stubGlobal('matchMedia', mm);
    await load();
    expect(mm).not.toHaveBeenCalled();
  });
});
