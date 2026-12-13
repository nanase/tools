import { afterEach, describe, expect, it, vi } from 'vitest';
import { askWorker, serveWorker } from '../../src/lib/ui/worker-ask';
import { FakeWorker, serveSelf } from '../helpers/fake-worker';

describe('askWorker', () => {
  it('Worker に依頼を送り、返事を受けたら Worker を捨てる', async () => {
    const w = new FakeWorker(),
      p = askWorker<number[], string>(() => w as unknown as Worker, [1, 2]);
    expect(w.asked).toEqual([[1, 2]]);
    w.reply({ ok: true, data: 'zone' });
    await expect(p).resolves.toBe('zone');
    expect(w.terminated).toBe(true);
  });

  it('値が null の返事も読めた返事にする', async () => {
    const w = new FakeWorker(),
      p = askWorker<null, null>(() => w as unknown as Worker, null);
    w.reply({ ok: true, data: null });
    await expect(p).resolves.toBeNull();
  });

  it.each([
    ['Worker が読めないと返した', (w: FakeWorker) => w.reply({ ok: false })],
    ['Worker を読み込めない', (w: FakeWorker) => w.fail()],
  ])('%sら拒否して Worker を捨てる', async (_, end) => {
    const w = new FakeWorker(),
      p = askWorker<null, string>(() => w as unknown as Worker, null);
    end(w);
    await expect(p).rejects.toThrow();
    expect(w.terminated).toBe(true);
  });

  it('Worker を作れなければ拒否する', async () => {
    await expect(
      askWorker<null, string>(() => {
        throw new Error('Worker が無い');
      }, null),
    ).rejects.toThrow();
  });
});

describe('serveWorker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const open = <I, O>(load: (m: I) => Promise<O>) => {
    const ask = serveSelf<I>();
    serveWorker(load);
    return ask;
  };

  it('届いた依頼を処理して返す', async () => {
    const ask = open(async (n: number) => n * 2);
    expect(await ask(21)).toEqual({ ok: true, data: 42 });
  });

  it('処理が拒否されたら読めなかったと返す', async () => {
    const ask = open(() => Promise.reject(new Error('読めない')));
    expect(await ask(1)).toEqual({ ok: false });
  });
});
