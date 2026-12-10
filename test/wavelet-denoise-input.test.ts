/**
 * 雑音除去と圧縮のページの入力の切り替え。ページの入口（client.ts）をそのまま読み込み、再生・録音・画面の部品を偽物にする。
 * 再生（deck.ts）は、偽の AudioContext で別に確かめる
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FileOpts {
  take: (b: unknown, n: number) => void;
  onLoad: () => void;
}
const page = vi.hoisted(() => ({
  picks: new Map<string, (v: string) => void>(),
  clip: (() => {}) as (e: unknown) => void,
  file: null as unknown,
  stop: vi.fn(),
  played: 0,
}));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => {} }));
vi.mock('../src/lib/plot/colormap', () => ({ sgLut: () => null }));
vi.mock('../src/lib/audio/gesture', () => ({
  onPick: (_: unknown, f: (e: unknown) => void) => {
    page.clip = f;
  },
  pickAct: () => 'start',
}));
vi.mock('../src/lib/audio-input/audio-file', () => ({
  bindAudioFile: (o: unknown) => {
    page.file = o;
  },
}));
vi.mock('../src/lib/audio-input/recorder', () => ({
  Recorder: class {
    on = false;
    stop = page.stop;
  },
  bindRecorder: () => {},
}));
vi.mock('../src/lib/ui/dom', async () => {
  const { fakeElement } = await import('./helpers/fake-element');
  const els = new Map<string, ReturnType<typeof fakeElement>>();
  const $ = (s: string) => {
    const e = els.get(s) ?? Object.assign(fakeElement(), { sel: s });
    els.set(s, e);
    return e;
  };
  return { $, $$: () => [], setText: () => {}, setHtml: () => {} };
});
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    constructor(root: { sel: string }, f: (v: string) => void) {
      page.picks.set(root.sel, f);
    }
  },
}));
vi.mock('../src/lib/ui/param', () => ({ ParamGroup: class {} }));
vi.mock('../src/lib/ui/theme', () => ({ cssVars: () => () => '' }));
vi.mock('../src/lib/ui/keep-height', () => ({ reserveHeight: () => {} }));
vi.mock('../src/tools/wavelet-denoise/fig', () => ({
  el: () => null,
  fx: () => '',
  paintGrid: () => {},
  wave: () => {},
}));
vi.mock('../src/tools/wavelet-denoise/deck', () => ({
  Deck: class {
    playing = false;
    sel = 0;
    set() {}
    ctx() {
      return null;
    }
    play() {
      page.played++;
      return Promise.resolve();
    }
  },
}));
vi.mock('../src/tools/wavelet-denoise/worker', () => ({ SC_F: [100], SC_HOP: 0.01 }));

/** 開いて、ワーカーへ頼んだ最後の依頼に結果を返せるようにする */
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
  await import('../src/tools/wavelet-denoise/client');
  const x = new Float32Array(8),
    sc = { d: x, cols: 1 };
  return {
    /** ためている依頼を送らせる */
    wait: () => vi.advanceTimersByTime(20),
    reply: () => {
      const data = { id, kind: 'dn', noisy: x, out: x, removed: x, sig: [], lam: [], keptJ: [], kept: 1, total: 1 };
      worker?.onmessage({ data: { ...data, snrIn: 0, snrOut: 0, scBefore: sc, scAfter: sc } });
    },
    pickSrc: (v: string) => page.picks.get('#ab-src')?.(v),
    pickClip: () => page.clip({ isTrusted: true }),
    loadFile: () => {
      const o = page.file as FileOpts;
      o.take({ numberOfChannels: 1, sampleRate: 48000, getChannelData: () => new Float32Array(48000) }, 48000);
    },
  };
}

beforeEach(() => {
  page.played = 0;
  page.stop.mockClear();
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', { addEventListener: () => {} });
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('Node', { TEXT_NODE: 3 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('雑音除去と圧縮の入力の切り替え', () => {
  it('マイクの準備中（録り始める前）に別の入力へ切り替えると、録音をやめる', async () => {
    const p = await open();
    p.pickSrc('mic');
    expect(page.stop).not.toHaveBeenCalled();
    p.pickSrc('file');
    expect(page.stop).toHaveBeenCalledTimes(1);
  });
  it('止まっている間にサンプル音源を選ぶと、その音がそろったら鳴らし始める', async () => {
    const p = await open();
    p.pickClip();
    p.wait();
    p.reply();
    expect(page.played).toBe(1);
  });
  it('音の無い入力へ切り替えると予約を解き、後でファイルを選んでも鳴らさない', async () => {
    const p = await open();
    p.wait();
    p.pickClip();
    p.pickSrc('file');
    p.wait();
    p.reply();
    p.loadFile();
    p.pickSrc('file');
    p.wait();
    p.reply();
    expect(page.played).toBe(0);
  });
});
