/**
 * 楽器の 6 ページの、曲のデータの読み直し用の Worker（tools/<id>/score-worker.ts）が、ページと同じデータを返すこと。
 * 読み直しの手順は test/lib/score-load.test.ts、ページの操作は test/piece-switch.test.ts
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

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
    await import(`../src/tools/${page}/score-worker.ts`);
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
        { PIECES } = (await import(`../src/tools/${page}/score.ts`)) as {
          PIECES: readonly { v: string; load?: () => Promise<unknown> }[];
        },
        loaded = PIECES.filter((p) => p.load);
      expect(loaded).not.toHaveLength(0);
      for (const pc of loaded) expect((await ask(pc.v)).data, pc.v).toEqual(await pc.load?.());
    },
  );

  it.each(['violin', 'trumpet'])('%s はどの曲も、ページと同じデータを返す', async (page) => {
    const ask = await open(page),
      { PIECES } = (await import(`../src/tools/${page}/score.ts`)) as { PIECES: readonly { file: string }[] },
      { loadScore } = (await import(`../src/tools/${page}/scores/load.ts`)) as {
        loadScore: (file: string) => Promise<unknown>;
      };
    for (const { file } of PIECES) expect((await ask(file)).data, file).toEqual(await loadScore(file));
  });

  it('読めない曲には、データのない返事を返す', async () => {
    const ask = await open('violin');
    await expect(ask('none')).resolves.toEqual({});
  });
});
