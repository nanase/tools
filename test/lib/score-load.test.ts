import { afterEach, describe, expect, it, vi } from 'vitest';
import { scoreRetry, serveScore } from '../../src/lib/music/score-load';

/** 読み直しの Worker の代わり。reply で返事、fail で Worker の読み込みの失敗を届ける */
class FakeScoreWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { preventDefault: () => void }) => void) | null = null;
  asked: string[] = [];
  terminated = false;
  postMessage(key: string): void {
    this.asked.push(key);
  }
  terminate(): void {
    this.terminated = true;
  }
  reply(data: object): void {
    this.onmessage?.({ data });
  }
  fail(): void {
    this.onerror?.({ preventDefault: () => {} });
  }
}
function open() {
  const workers: FakeScoreWorker[] = [],
    retry = scoreRetry<string>(() => {
      const w = new FakeScoreWorker();
      workers.push(w);
      return w as unknown as Worker;
    });
  return { workers, retry };
}
const broken = () => Promise.reject(new Error('Importing a module script failed.'));
const tick = () => new Promise((r) => setTimeout(r));

describe('scoreRetry', () => {
  it('読めたら Worker を作らない', async () => {
    const { workers, retry } = open();
    await expect(retry(async () => 'data', 'a')).resolves.toBe('data');
    expect(workers).toHaveLength(0);
  });

  it('読めなければ Worker に曲を頼み、返ったら Worker を捨てる', async () => {
    const { workers, retry } = open(),
      p = retry(broken, 'a');
    await tick();
    expect(workers[0].asked).toEqual(['a']);
    workers[0].reply({ data: 'data' });
    await expect(p).resolves.toBe('data');
    expect(workers[0].terminated).toBe(true);
  });

  it('同じ曲の読み込みが並んだら 1 つの Worker を待ち、読んだ曲は覚える', async () => {
    const { workers, retry } = open(),
      first = retry(broken, 'a'),
      second = retry(broken, 'a');
    await tick();
    expect(workers).toHaveLength(1);
    workers[0].reply({ data: 'data' });
    await expect(first).resolves.toBe('data');
    await expect(second).resolves.toBe('data');
    const load = vi.fn(broken);
    await expect(retry(load, 'a')).resolves.toBe('data');
    expect(load).not.toHaveBeenCalled();
    expect(workers).toHaveLength(1);
  });

  it.each([
    ['Worker が読めないと返した', (w: FakeScoreWorker) => w.reply({})],
    ['Worker を読み込めない', (w: FakeScoreWorker) => w.fail()],
  ])('%sら失敗にして、次は Worker を作り直す', async (_, end) => {
    const { workers, retry } = open();
    for (const n of [1, 2]) {
      const p = retry(broken, 'a');
      await tick();
      expect(workers).toHaveLength(n);
      end(workers[n - 1]);
      await expect(p).rejects.toThrow();
      expect(workers[n - 1].terminated).toBe(true);
    }
  });

  it('手持ちのファイルの曲は Worker で読み直さない', async () => {
    const { workers, retry } = open();
    await expect(retry(broken, 'file')).rejects.toThrow();
    expect(workers).toHaveLength(0);
  });
});

describe('serveScore', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('読めたらデータを、読めなければ空の返事を返す', async () => {
    const sent: object[] = [],
      self = {
        onmessage: null as null | ((e: { data: string }) => void),
        postMessage: (m: object) => sent.push(m),
      };
    vi.stubGlobal('self', self);
    serveScore(async (key) => (key === 'a' ? 'data' : Promise.reject(new Error(key))));
    self.onmessage?.({ data: 'a' });
    self.onmessage?.({ data: 'b' });
    await tick();
    expect(sent).toEqual([{ data: 'data' }, {}]);
  });
});
