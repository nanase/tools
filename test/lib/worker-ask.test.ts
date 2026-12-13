import { afterEach, describe, expect, it, vi } from 'vitest';
import { askWorker, serveWorker } from '../../src/lib/ui/worker-ask';

/** 読み直しの Worker の代わり。reply で返事、fail で Worker の読み込みの失敗を届ける */
class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { preventDefault: () => void }) => void) | null = null;
  asked: unknown[] = [];
  terminated = false;
  postMessage(m: unknown): void {
    this.asked.push(m);
  }
  terminate(): void {
    this.terminated = true;
  }
  reply(data: unknown): void {
    this.onmessage?.({ data });
  }
  fail(): void {
    this.onerror?.({ preventDefault: () => {} });
  }
}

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
    let done = (_: unknown) => {};
    const self = {
      onmessage: null as null | ((e: { data: I }) => void),
      postMessage: (m: unknown) => done(structuredClone(m)),
    };
    vi.stubGlobal('self', self);
    serveWorker(load);
    return (m: I) =>
      new Promise((resolve) => {
        done = resolve;
        self.onmessage?.({ data: m });
      });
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
