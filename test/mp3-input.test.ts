/**
 * MP3 のページの入力の切り替え。ページの入口（client.ts）をそのまま読み込み、再生・計算のワーカー・画面の部品を偽物にする
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FileOpts {
  take: (b: unknown, n: number) => void;
  onLoad: () => void;
}
const page = vi.hoisted(() => ({
  picks: new Map<string, (v: string) => void>(),
  sample: (() => {}) as (e: unknown) => void,
  file: null as unknown,
  loop: (() => {}) as (dt: number) => void,
  /** 今鳴らす列と、全体の波形を描いた順 */
  cur: null as Float32Array | null,
  drawn: [] as string[],
  played: 0,
}));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => {} }));
vi.mock('../src/lib/audio/deck', () => ({
  Deck: class {
    playing = false;
    sel = 0;
    dur = 0;
    get cur() {
      return page.cur;
    }
    set(tracks: Float32Array[][]) {
      page.cur = tracks[0]?.[0] ?? null;
    }
    volume() {}
    pos() {
      return 0;
    }
    ctx() {
      return null;
    }
    play() {
      page.played++;
      return Promise.resolve();
    }
  },
}));
vi.mock('../src/lib/audio/gesture', () => ({
  onPick: (_: unknown, f: (e: unknown) => void) => {
    page.sample = f;
  },
  pickAct: () => 'start',
}));
vi.mock('../src/lib/audio-input/audio-file', () => ({
  bindAudioFile: (o: unknown) => {
    page.file = o;
  },
}));
vi.mock('../src/lib/gfx/wave-canvas', () => ({
  drawOverview: () => page.drawn.push('wave'),
  clearedSurface: () => page.drawn.push('clear'),
}));
vi.mock('../src/lib/ui/dom', async () => {
  const { fakeElement } = await import('./helpers/fake-element');
  const els = new Map<string, ReturnType<typeof fakeElement>>();
  const $ = (s: string) => {
    const e = els.get(s) ?? Object.assign(fakeElement(), { sel: s });
    els.set(s, e);
    return e;
  };
  return { $, $$: () => [], setText: () => {} };
});
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    constructor(root: { sel: string }, f: (v: string) => void) {
      page.picks.set(root.sel, f);
    }
  },
}));
vi.mock('../src/lib/ui/param', () => ({ ParamGroup: class {} }));
vi.mock('../src/lib/ui/theme', () => ({ onThemeChange: () => {} }));
vi.mock('../src/lib/ui/how-player', () => ({
  HowPlayer: class {
    seen = false;
    cards = [];
    i = 0;
    u = 0;
    sync() {}
    advance() {}
    paintBar() {}
  },
}));
vi.mock('../src/lib/ui/frame-loop', () => ({
  frameLoop: (f: (dt: number) => void) => {
    page.loop = f;
    return { start() {} };
  },
}));
vi.mock('../src/tools/mp3/fig', () => ({ COL: {}, drawSg: () => {}, readCols: () => {} }));
vi.mock('../src/tools/mp3/story', () => ({ STEPS: [], caption: () => '', drawStory: () => {} }));

/** 開いて、ワーカーの返事を順に渡せるようにする */
async function open() {
  let worker: { onmessage: (e: { data: unknown }) => void } | null = null;
  let id = 0;
  vi.stubGlobal(
    'Worker',
    class {
      onmessage = () => {};
      constructor() {
        worker = this;
      }
      postMessage(j: { id?: number }) {
        id = j.id ?? id;
      }
    },
  );
  vi.resetModules();
  await import('../src/tools/mp3/client');
  await Promise.resolve();
  const x = new Float32Array(8);
  const send = (data: object) => worker?.onmessage({ data });
  return {
    /** 音源の準備ができた返事 */
    source: () => send({ kind: 'src', ch: [x], so: {} }),
    /** 圧縮と評価の返事 */
    async result() {
      send({ kind: 'enc', id, bytes: x, stats: {} });
      await new Promise((r) => setTimeout(r, 0));
      send({ kind: 'an', id, al: [x], diff: [x], ev: { over: 0, nmr: 0 }, sd: {} });
    },
    pickKind: (v: string) => page.picks.get('#ls-src')?.(v),
    pickSample: () => page.sample({ isTrusted: true }),
    loadFile: () => {
      const o = page.file as FileOpts;
      o.take({ numberOfChannels: 1, getChannelData: () => x }, 8);
      /* 実際はファイルのタブを押し直すか、そのまま音源を替える */
      page.picks.get('#ls-src')?.('file');
    },
    frame: () => page.loop(0),
  };
}

beforeEach(() => {
  page.cur = null;
  page.drawn.length = 0;
  page.played = 0;
  vi.stubGlobal('document', { addEventListener: () => {} });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
    },
  );
  vi.stubGlobal(
    'OfflineAudioContext',
    class {
      decodeAudioData = async () => ({ numberOfChannels: 1, getChannelData: () => new Float32Array(8) });
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MP3 の入力の切り替え', () => {
  it('音の無い入力へ切り替えると、全体の波形を消す', async () => {
    const p = await open();
    p.source();
    await p.result();
    p.frame();
    expect(page.drawn).toEqual(['wave']);
    p.pickKind('file');
    p.frame();
    expect(page.drawn).toEqual(['wave', 'clear']);
  });
  it('止まっている間にサンプル音源を選ぶと、結果がそろったら鳴らし始める', async () => {
    const p = await open();
    p.pickSample();
    p.source();
    await p.result();
    expect(page.played).toBe(1);
  });
  it('音の無い入力へ切り替えると予約を解き、後でファイルを選んでも鳴らさない', async () => {
    const p = await open();
    p.pickSample();
    p.pickKind('file');
    p.loadFile();
    p.source();
    await p.result();
    expect(page.played).toBe(0);
  });
  it('音の無い入力へ切り替えた後に前の音源の準備ができても、その音を戻さない', async () => {
    const p = await open();
    p.pickKind('file');
    p.source();
    await p.result();
    expect(page.cur).toBeNull();
  });
});
