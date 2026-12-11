/**
 * MP3 のページの入力の切り替え。ページの入口（client.ts）をそのまま読み込み、再生・計算のワーカー・画面の部品を偽物にする
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubWorker } from './helpers/fake-page';

interface FileOpts {
  take: (b: unknown, n: number) => void;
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
  /** 画面へ書いた文字（セレクタごとの最後の値） */
  text: new Map<string, string>(),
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
    return () => {};
  },
}));
vi.mock('../src/lib/gfx/wave-canvas', () => ({
  COL: {},
  readCols: () => {},
  drawOverview: () => page.drawn.push('wave'),
  clearedSurface: () => page.drawn.push('clear'),
}));
vi.mock('../src/lib/ui/dom', async () => ({
  ...(await import('./helpers/fake-page')).fakeDom(),
  setText: (sel: string, v: string) => page.text.set(sel, v),
}));
vi.mock('../src/lib/ui/choice', async () => ({
  Choice: (await import('./helpers/fake-page')).fakeChoice(page.picks),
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
  const worker = stubWorker();
  vi.resetModules();
  await import('../src/tools/mp3/client');
  const { $ } = await import('../src/lib/ui/dom');
  await Promise.resolve();
  const x = new Float32Array(8);
  return {
    /** 音源の準備ができた返事 */
    source: () => worker.send({ kind: 'src', ch: [x], so: {} }),
    /** 圧縮と評価の返事 */
    async result() {
      const id = worker.id();
      worker.send({ kind: 'enc', id, bytes: x, stats: {} });
      await new Promise((r) => setTimeout(r, 0));
      worker.send({ kind: 'an', id, al: [x], diff: [x], ev: { over: 0, nmr: 0 }, sd: {} });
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
    /** 圧縮の途中経過の返事 */
    progress: () => worker.send({ kind: 'prog', id: worker.id(), p: 0.5 }),
    /** 計算中の表示と、その進み具合 */
    busy: () => !$('#mp3-busy').hidden,
    width: () => $('#mp3-prog').style.width,
  };
}

beforeEach(() => {
  page.cur = null;
  page.drawn.length = 0;
  page.played = 0;
  page.text.clear();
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
  it('圧縮中の途中経過で、進み具合を出す', async () => {
    const p = await open();
    p.source();
    p.progress();
    expect(p.busy()).toBe(true);
    expect(p.width()).toBe('50%');
  });
  it('圧縮中に音の無い入力へ切り替えると、後から途中経過が届いても計算中を出さない', async () => {
    const p = await open();
    p.source();
    p.pickKind('file');
    p.progress();
    await p.result();
    expect(p.busy()).toBe(false);
  });
  it('音の無い入力へ切り替えると、前の音の数値を消す', async () => {
    const p = await open();
    p.source();
    await p.result();
    const ids = ['#rd-ratio', '#rd-over', '#rd-nmr', '#k-0', '#k-1', '#k-2', '#how-set'];
    const shown = () => ids.map((s) => page.text.get(s));
    expect(shown()).not.toContain('—');
    p.pickKind('file');
    expect(shown()).toEqual(['—', '—', '—', '\u00a0', '\u00a0', '\u00a0', '']);
  });
});
