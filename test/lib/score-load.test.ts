import { describe, expect, it } from 'vitest';
import { retryInWorker } from '../../src/lib/music/score-load';

/** 読み直しの Worker の代わり。reply で返事、fail で Worker の読み込みの失敗を届ける */
class FakeScoreWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  asked: string[] = [];
  terminated = false;
  postMessage(id: string): void {
    this.asked.push(id);
  }
  terminate(): void {
    this.terminated = true;
  }
  reply(data: object): void {
    this.onmessage?.({ data });
  }
  fail(): void {
    this.onerror?.();
  }
}
function spawner() {
  const workers: FakeScoreWorker[] = [],
    spawn = () => {
      const w = new FakeScoreWorker();
      workers.push(w);
      return w as unknown as Worker;
    };
  return { workers, spawn };
}
const broken = () => Promise.reject(new Error('Importing a module script failed.'));
const tick = () => new Promise((r) => setTimeout(r));

describe('retryInWorker', () => {
  it('読めたら Worker を作らない', async () => {
    const { workers, spawn } = spawner();
    await expect(retryInWorker(async () => 'data', spawn, 'a')).resolves.toBe('data');
    expect(workers).toHaveLength(0);
  });

  it('読めなければ Worker に曲を頼み、返ったら Worker を捨てる', async () => {
    const { workers, spawn } = spawner(),
      p = retryInWorker(broken, spawn, 'a');
    await tick();
    expect(workers[0].asked).toEqual(['a']);
    workers[0].reply({ data: 'data' });
    await expect(p).resolves.toBe('data');
    expect(workers[0].terminated).toBe(true);
  });

  it.each([
    ['Worker が読めないと返した', (w: FakeScoreWorker) => w.reply({})],
    ['Worker を読み込めない', (w: FakeScoreWorker) => w.fail()],
  ])('%sら失敗にして、次は Worker を作り直す', async (_, end) => {
    const { workers, spawn } = spawner();
    for (const n of [1, 2]) {
      const p = retryInWorker(broken, spawn, 'a');
      await tick();
      expect(workers).toHaveLength(n);
      end(workers[n - 1]);
      await expect(p).rejects.toThrow();
      expect(workers[n - 1].terminated).toBe(true);
    }
  });

  it('手持ちのファイルの曲は Worker で読み直さない', async () => {
    const { workers, spawn } = spawner();
    await expect(retryInWorker(broken, spawn, 'file')).rejects.toThrow();
    expect(workers).toHaveLength(0);
  });
});
