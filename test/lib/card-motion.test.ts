import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArtModule } from '../../src/lib/cards/draw';

/* 図柄の読み込みは、試験ごとに失敗と成功を決める */
const load = vi.hoisted(() => vi.fn<() => Promise<ArtModule>>());
vi.mock('../../src/scripts/card-arts', () => ({ LOAD: { x: load } }));

const ART: ArtModule = { art: (t) => `t=${t}`, loop: 10 };

/** requestAnimationFrame に予約された描画 */
let frames: FrameRequestCallback[] = [];

beforeEach(() => {
  vi.resetModules();
  load.mockReset();
  frames = [];
  vi.stubGlobal('document', { querySelectorAll: () => [] });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const card = () => ({ dataset: { art: 'x' }, innerHTML: 'still' }) as unknown as SVGSVGElement;

/** 読み込みの成否が伝わるまで待つ */
const settle = () => new Promise((ok) => setTimeout(ok, 0));

const draw = () => {
  for (const f of frames.splice(0)) f(performance.now());
};

describe('カードの図柄の読み込み', () => {
  it('読めなかった図柄は止まっている絵のままで、次に乗せたときに読み直して動く', async () => {
    load.mockRejectedValueOnce(new Error('読めない')).mockResolvedValue(ART);
    const { play, drop } = await import('../../src/scripts/card-motion');
    const svg = card();

    play(svg);
    await settle();
    draw();
    expect(svg.innerHTML).toBe('still');

    drop(svg);
    play(svg);
    await settle();
    draw();
    expect(load).toHaveBeenCalledTimes(2);
    expect(svg.innerHTML).toMatch(/^t=/);
  });

  it('読めた図柄は読み直さない', async () => {
    load.mockResolvedValue(ART);
    const { play } = await import('../../src/scripts/card-motion');
    const svg = card();

    play(svg);
    await settle();
    play(svg);
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
  });
});

/** 絵を作る Worker の代わり。ask に届いた依頼を記録し、reply で返事を届ける */
class FakeCardWorker {
  static all: FakeCardWorker[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { preventDefault: () => void }) => void) | null = null;
  asked: { key: string; t: number }[] = [];
  terminated = false;
  constructor(readonly url: URL) {
    FakeCardWorker.all.push(this);
  }
  postMessage(m: { key: string; t: number }): void {
    this.asked.push(m);
  }
  terminate(): void {
    this.terminated = true;
  }
  reply(r: { key: string; svg?: string; loop?: number }): void {
    this.onmessage?.({ data: r });
  }
}

describe('Safari で失敗した図柄の読み込み', () => {
  beforeEach(() => {
    FakeCardWorker.all = [];
    vi.stubGlobal('Worker', FakeCardWorker);
  });

  it('import() に失敗したら Worker に絵を頼み、届いた絵で動かす', async () => {
    load.mockRejectedValue(new Error('Importing a module script failed.'));
    const { play } = await import('../../src/scripts/card-motion');
    const svg = card();

    play(svg);
    await settle();
    expect(FakeCardWorker.all).toHaveLength(1);
    const w = FakeCardWorker.all[0];
    expect(w.url.pathname).toMatch(/card-worker\.ts$/);
    expect(w.asked).toEqual([{ key: 'x', t: 0 }]);
    /* 最初の絵が届くまでは止まっている絵のまま */
    draw();
    expect(svg.innerHTML).toBe('still');

    w.reply({ key: 'x', svg: 't=0', loop: 10 });
    await settle();
    draw();
    expect(svg.innerHTML).toBe('t=0');
    /* 描くたびに次の絵を頼む。返事を待つ間は重ねて頼まない */
    expect(w.asked).toHaveLength(2);
    expect(w.asked[1].key).toBe('x');
    draw();
    expect(w.asked).toHaveLength(2);
    w.reply({ key: 'x', svg: 't=next', loop: 10 });
    await settle();
    draw();
    expect(svg.innerHTML).toBe('t=next');
    expect(w.asked).toHaveLength(3);
  });

  it('Worker で読めた図柄は、次に乗せても import() も Worker も作り直さない', async () => {
    load.mockRejectedValue(new Error('Importing a module script failed.'));
    const { play, drop } = await import('../../src/scripts/card-motion');
    const svg = card();

    play(svg);
    await settle();
    FakeCardWorker.all[0].reply({ key: 'x', svg: 't=0', loop: 10 });
    await settle();
    drop(svg);
    play(svg);
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
    expect(FakeCardWorker.all).toHaveLength(1);
  });

  it('Worker も読めなかったら止まっている絵のままで、次に乗せたときに読み直す', async () => {
    load.mockRejectedValue(new Error('Importing a module script failed.'));
    const { play, drop } = await import('../../src/scripts/card-motion');
    const svg = card();

    play(svg);
    await settle();
    FakeCardWorker.all[0].reply({ key: 'x' });
    await settle();
    draw();
    expect(svg.innerHTML).toBe('still');

    drop(svg);
    play(svg);
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    const w = FakeCardWorker.all[0];
    expect(w.asked).toHaveLength(2);
    w.reply({ key: 'x', svg: 't=0', loop: 10 });
    await settle();
    draw();
    expect(svg.innerHTML).toBe('t=0');
  });

  it('Worker を読み込めなければ止まっている絵のままで、次に乗せたときに Worker を作り直す', async () => {
    load.mockRejectedValue(new Error('Importing a module script failed.'));
    const { play, drop } = await import('../../src/scripts/card-motion');
    const svg = card();

    play(svg);
    await settle();
    FakeCardWorker.all[0].onerror?.({ preventDefault: () => {} });
    await settle();
    expect(FakeCardWorker.all[0].terminated).toBe(true);
    draw();
    expect(svg.innerHTML).toBe('still');

    drop(svg);
    play(svg);
    await settle();
    expect(FakeCardWorker.all).toHaveLength(2);
  });

  it('読めた図柄では Worker を作らない', async () => {
    load.mockResolvedValue(ART);
    const { play } = await import('../../src/scripts/card-motion');
    play(card());
    await settle();
    expect(FakeCardWorker.all).toHaveLength(0);
  });
});

describe('図柄の Worker', () => {
  it('ページと同じ絵と 1 周を返す', async () => {
    vi.resetModules();
    vi.doUnmock('../../src/scripts/card-arts');
    let done = (_: unknown) => {};
    const self = {
      onmessage: null as null | ((e: { data: { key: string; t: number } }) => Promise<void>),
      postMessage: (m: unknown) => done(structuredClone(m)),
    };
    vi.stubGlobal('self', self);
    await import('../../src/scripts/card-worker');
    const ask = (key: string, t: number) =>
      new Promise<unknown>((resolve) => {
        done = resolve;
        void self.onmessage?.({ data: { key, t } });
      });
    const { LOAD } = await vi.importActual<typeof import('../../src/scripts/card-arts')>('../../src/scripts/card-arts');
    for (const key of Object.keys(LOAD).slice(0, 5)) {
      const a = await LOAD[key]();
      expect(await ask(key, 1.5), key).toEqual({ key, svg: a.art(1.5), loop: a.loop });
    }
    expect(await ask('無い図柄', 0)).toEqual({ key: '無い図柄' });
  });
});
