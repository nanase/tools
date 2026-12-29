import { describe, expect, it, vi } from 'vitest';
import { launchLayoutBrowsers, layoutQueueFailures, runLayoutQueue } from '../../scripts/layout-browsers';

describe('launchLayoutBrowsers', () => {
  it('一部が起動できなくても、起動できた Chrome とサーバをすべて止める', async () => {
    const stop1 = vi.fn().mockRejectedValue(new Error('終了失敗'));
    const stop2 = vi.fn().mockResolvedValue(undefined);
    const closeServer = vi.fn();
    let n = 0;
    const launch = () => {
      n++;
      return n === 2 ? Promise.reject(new Error('起動失敗')) : Promise.resolve({ stop: n === 1 ? stop1 : stop2 });
    };
    await expect(launchLayoutBrowsers(3, launch, closeServer)).rejects.toThrow('起動失敗');
    expect(stop1).toHaveBeenCalledOnce();
    expect(stop2).toHaveBeenCalledOnce();
    expect(closeServer).toHaveBeenCalledOnce();
  });
});

describe('runLayoutQueue', () => {
  it('途中で切れた窓のページを失敗にし、ほかの窓は残りを調べる', async () => {
    const browsers = [{ closed: false }, { closed: false }];
    const visited: string[] = [];
    const result = await runLayoutQueue(['a', 'b', 'c', 'd'], browsers, async (page, window) => {
      visited.push(`${window}:${page}`);
      if (page === 'a') browsers[0].closed = true;
      await Promise.resolve();
    });
    expect(visited).toEqual(['0:a', '1:b', '1:c', '1:d']);
    expect(result).toEqual({ interrupted: [{ page: 'a', window: 0 }], unopened: [], disconnected: [0] });
    expect(layoutQueueFailures(result)).toEqual([
      'a: 窓 1 の Chrome が切れたため、検査を完了できませんでした',
      '窓 1 の Chrome との接続が切れました',
    ]);
  });

  it('すべての窓が切れたら、残ったページも失敗にする', async () => {
    const browsers = [{ closed: false }, { closed: false }];
    const result = await runLayoutQueue(['a', 'b', 'c'], browsers, async (_page, window) => {
      browsers[window].closed = true;
    });
    expect(result.unopened).toEqual(['c']);
    expect(result.interrupted).toEqual([
      { page: 'a', window: 0 },
      { page: 'b', window: 1 },
    ]);
    expect(layoutQueueFailures(result)).toContain('c: 開いていません');
  });

  it('最後のページで切れても失敗にする', async () => {
    const browser = { closed: false };
    const result = await runLayoutQueue(['a'], [browser], async () => {
      browser.closed = true;
    });
    expect(result.unopened).toEqual([]);
    expect(layoutQueueFailures(result)).toEqual([
      'a: 窓 1 の Chrome が切れたため、検査を完了できませんでした',
      '窓 1 の Chrome との接続が切れました',
    ]);
  });

  it('ページを調べ終えた窓が、別の窓の作業中に切れても失敗にする', async () => {
    const browsers = [{ closed: false }, { closed: false }];
    const result = await runLayoutQueue(['a', 'b'], browsers, async (page) => {
      await Promise.resolve();
      if (page === 'b') {
        await Promise.resolve();
        browsers[0].closed = true;
      }
    });
    expect(result.interrupted).toEqual([]);
    expect(result.unopened).toEqual([]);
    expect(layoutQueueFailures(result)).toEqual(['窓 1 の Chrome との接続が切れました']);
  });

  it('開始前の切断も失敗にする', async () => {
    const record = vi.fn();
    const result = await runLayoutQueue(['a'], [{ closed: true }], record);
    expect(record).not.toHaveBeenCalled();
    expect(layoutQueueFailures(result)).toEqual(['窓 1 の Chrome との接続が切れました', 'a: 開いていません']);
  });

  it('専用の Chrome だけを使う窓でもページを調べる', async () => {
    const record = vi.fn().mockResolvedValue(undefined);
    const result = await runLayoutQueue(['lens'], [null], record);
    expect(record).toHaveBeenCalledWith('lens', 0);
    expect(layoutQueueFailures(result)).toEqual([]);
  });
});
