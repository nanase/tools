import { afterEach, describe, expect, it, vi } from 'vitest';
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

describe('読み直しの Worker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  /** ページの Worker を読み込んで、曲の名前を送ると返事が返る関数にする */
  async function open(page: string) {
    let done = (_: { data?: unknown }) => {};
    const self = {
      onmessage: null as null | ((e: { data: string }) => void),
      /* 実際の Worker と同じく、写しを渡す（写せない値があると失敗する） */
      postMessage: (m: { data?: unknown }) => done(structuredClone(m)),
    };
    vi.stubGlobal('self', self);
    await import(`../../src/tools/${page}/score-worker.ts`);
    return (id: string) =>
      new Promise<{ data?: unknown }>((resolve) => {
        done = resolve;
        self.onmessage?.({ data: id });
      });
  }

  it.each(['piano', 'organ', 'fm-synth', 'guitar'])(
    '%s は読み込む曲のどれも、ページと同じデータを返す',
    async (page) => {
      const ask = await open(page),
        { PIECES } = (await import(`../../src/tools/${page}/score.ts`)) as {
          PIECES: readonly { v: string; load?: () => Promise<unknown> }[];
        },
        loaded = PIECES.filter((p) => p.load);
      expect(loaded).not.toHaveLength(0);
      for (const pc of loaded) expect((await ask(pc.v)).data, pc.v).toEqual(await pc.load?.());
    },
  );

  it.each(['violin', 'trumpet'])('%s はどの曲も、ページと同じデータを返す', async (page) => {
    const ask = await open(page),
      { PIECES } = (await import(`../../src/tools/${page}/score.ts`)) as { PIECES: readonly { file: string }[] },
      { loadScore } = (await import(`../../src/tools/${page}/scores/load.ts`)) as {
        loadScore: (file: string) => Promise<unknown>;
      };
    for (const { file } of PIECES) expect((await ask(file)).data, file).toEqual(await loadScore(file));
  });

  it('読めない曲には、データのない返事を返す', async () => {
    const ask = await open('violin');
    await expect(ask('none')).resolves.toEqual({});
  });
});
