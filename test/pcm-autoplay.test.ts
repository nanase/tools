/**
 * PCM のページの自動再生の予約。ページの入口（client.ts）をそのまま読み込み、再生・計算の頼み方・画面の部品を偽物にする
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalcLoopOpts } from '../src/lib/audio/calc-loop';
import type { Job, Out } from '../src/tools/pcm/worker';

const page = vi.hoisted(() => ({
  calc: null as unknown,
  pick: (() => {}) as (e: unknown) => void,
  played: 0,
  rec: { on: false, preparing: false },
}));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => {} }));
vi.mock('../src/lib/audio/deck', () => ({
  Deck: class {
    playing = false;
    sel = 0;
    set() {}
    volume() {}
    ctx() {
      return null;
    }
    play() {
      page.played++;
      return Promise.resolve();
    }
  },
}));
vi.mock('../src/lib/audio/deck-panel', () => ({
  DeckPanel: class {
    keys = [];
    touch() {}
  },
}));
vi.mock('../src/lib/audio/calc-loop', () => ({
  CalcLoop: class {
    constructor(o: unknown) {
      page.calc = o;
    }
    run() {}
  },
}));
vi.mock('../src/lib/audio-input/listen-source', () => ({
  ListenSource: class {
    rec = page.rec;
    syncTab() {}
  },
}));
vi.mock('../src/lib/audio/gesture', () => ({
  onPick: (_: unknown, f: (e: unknown) => void) => {
    page.pick = f;
  },
  pickAct: () => 'start',
}));
vi.mock('../src/lib/ui/dom', async () => {
  const { fakeElement } = await import('./helpers/fake-element');
  const el = fakeElement();
  return { $: () => el, $$: () => [], setText: () => {} };
});
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    setOff() {}
  },
}));
vi.mock('../src/lib/ui/param', () => ({
  ParamGroup: class {
    setOff() {}
  },
}));
vi.mock('../src/lib/ui/story-how', () => ({
  StoryHow: class {
    how = { sync() {} };
  },
}));
vi.mock('../src/lib/ui/frame-loop', () => ({ frameLoop: () => ({ start() {} }) }));

const OUT = { x: [], so: [], qy: [], bo: [], F: 48000, snrQ: 0 } as unknown as Out;
async function open(): Promise<CalcLoopOpts<Job, Out>> {
  vi.resetModules();
  await import('../src/tools/pcm/client');
  return page.calc as CalcLoopOpts<Job, Out>;
}

beforeEach(() => {
  page.played = 0;
  page.rec.preparing = false;
  vi.stubGlobal('Worker', class {});
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PCM の自動再生の予約', () => {
  it('止まっている間にサンプル音源を選ぶと、計算した音がそろったら鳴らし始める', async () => {
    const calc = await open();
    page.pick({ isTrusted: true });
    calc.done(OUT);
    expect(page.played).toBe(1);
  });
  it('音の無い入力へ切り替わると予約を解き、後で音がそろっても鳴らさない', async () => {
    const calc = await open();
    page.pick({ isTrusted: true });
    calc.empty();
    calc.done(OUT);
    expect(page.played).toBe(0);
  });
  it('マイクの準備中にサンプル音源を選んでも鳴らさない', async () => {
    const calc = await open();
    page.rec.preparing = true;
    page.pick({ isTrusted: true });
    calc.done(OUT);
    expect(page.played).toBe(0);
  });
  it('計算が落ちたら予約を解き、後で音がそろっても鳴らさない', async () => {
    const calc = await open();
    page.pick({ isTrusted: true });
    calc.fail?.();
    calc.done(OUT);
    expect(page.played).toBe(0);
  });
});
