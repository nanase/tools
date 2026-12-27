/**
 * MP3 のページの入力の切り替え。ページのエントリポイント（client.ts）をそのまま読み込み、再生・計算のワーカー・画面の部品を偽物にする
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CALC_FAIL, CALC_GONE } from '../src/lib/audio/calc-fail';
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
  /** デコードの応答。省略すると成功する。テストが差し替える */
  decode: null as (() => Promise<unknown>) | null,
  /** 設定の部品へ渡す、値が変わったときの処理 */
  params: (() => {}) as (v: object, k: string) => void,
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
vi.mock('../src/lib/ui/param', () => ({
  ParamGroup: class {
    constructor(_: unknown, f: (v: object, k: string) => void) {
      page.params = f;
    }
    set() {}
  },
}));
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

/** 開いて、ワーカーの応答を順に渡せるようにする */
async function open() {
  const worker = stubWorker();
  /* 依頼した処理を順に記録する（準備の応答には、依頼した側の番号 srcKey を付けて返す） */
  const jobs: { kind: string; id?: number; srcKey?: string }[] = [];
  vi.stubGlobal(
    'Worker',
    class extends (globalThis.Worker as unknown as new () => { postMessage(j: object): void }) {
      override postMessage(j: { kind: string }) {
        jobs.push(j);
        super.postMessage(j);
      }
    },
  );
  vi.resetModules();
  await import('../src/tools/mp3/client');
  const { $ } = await import('../src/lib/ui/dom');
  await Promise.resolve();
  const x = new Float32Array(8);
  const sources = () => jobs.filter((j) => j.kind === 'gen' || j.kind === 'src');
  /** 圧縮の応答。デコードして評価を依頼するまで待つ */
  const encoded = async (id = worker.id()) => {
    worker.send({ kind: 'enc', id, bytes: x, stats: {} });
    await new Promise((r) => setTimeout(r, 0));
  };
  /** 評価の応答 */
  const analyzed = (id = worker.id()) =>
    worker.send({ kind: 'an', id, al: [x], diff: [x], ev: { over: 0, nmr: 0 }, sd: {} });
  return {
    /** n 番目（省くと最後）に依頼した音源の準備ができた応答 */
    source: (n = -1) => worker.send({ kind: 'src', srcKey: sources().at(n)?.srcKey, ch: [x], so: {} }),
    /** 圧縮と評価の応答 */
    async result() {
      const id = worker.id();
      await encoded(id);
      analyzed(id);
    },
    encoded,
    analyzed,
    /** 頼んだ音源の準備の数 */
    sources: () => sources().length,
    /** 頼んだ圧縮の数 */
    encodes: () => jobs.filter((j) => j.kind === 'enc').length,
    pickSrc: (v: string) => page.picks.get('#p-src')?.(v),
    pickKind: (v: string) => page.picks.get('#ls-src')?.(v),
    pickSample: () => page.sample({ isTrusted: true }),
    loadFile: () => {
      const o = page.file as FileOpts;
      o.take({ numberOfChannels: 1, getChannelData: () => x }, 8);
      /* 実際はファイルのタブを押し直すか、そのまま音源を替える */
      page.picks.get('#ls-src')?.('file');
    },
    frame: () => page.loop(0),
    /** Worker の計算の例外と、スクリプトを読み込めない失敗 */
    fail: worker.fail,
    gone: worker.gone,
    /** ビットレートを替えた（省くと同じ設定。結果が残っていれば頼み直さない） */
    change: (kbps = 128) => page.params({ kbps, lp: 0x7fffffff, vol: -9 }, 'kbps'),
    /** 画面へ書いた文字 */
    text: (sel: string) => page.text.get(sel),
    /** 圧縮の途中経過の応答 */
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
  page.decode = null;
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
      decodeAudioData = () =>
        page.decode?.() ?? Promise.resolve({ numberOfChannels: 1, getChannelData: () => new Float32Array(8) });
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
  it('続けて音源を切り替えると、前の音源の準備の返事は使わない', async () => {
    const p = await open();
    p.pickSrc('drums');
    p.source(0);
    expect(p.encodes()).toBe(0);
    p.source(1);
    expect(p.encodes()).toBe(1);
  });
  it('評価の返事を待つ間に音の無い入力を通って同じ音源へ戻すと、鳴らす音を入れ直す', async () => {
    const p = await open();
    p.source();
    await p.encoded();
    p.pickKind('file');
    p.pickKind('test');
    /* 戻す前に依頼した評価の応答は、準備の応答より先に届く */
    p.analyzed();
    p.source();
    await p.result();
    expect(page.cur).not.toBeNull();
  });
});

describe('MP3 の計算の失敗', () => {
  const ids = ['#rd-ratio', '#rd-over', '#rd-nmr', '#k-0', '#k-1', '#k-2', '#how-set'];
  /** 失敗する復号と、後から失敗させる手段 */
  const holdDecode = () => {
    let ng: (e: Error) => void = () => {};
    page.decode = () =>
      new Promise((_, r) => {
        ng = r;
      });
    return {
      reject: async () => {
        ng(new Error('x'));
        await new Promise((r) => setTimeout(r, 0));
      },
    };
  };

  it('Worker の計算が落ちたら、計算中をやめ、前の音と数値を消して知らせる', async () => {
    const p = await open();
    p.source();
    await p.result();
    p.change(192);
    p.frame();
    expect(page.cur).not.toBeNull();
    p.fail();
    expect(p.busy()).toBe(false);
    expect(p.text('#mp3-msg')).toBe(CALC_FAIL);
    expect(page.cur).toBeNull();
    expect(ids.map((s) => page.text.get(s))).toEqual(['—', '—', '—', '\u00a0', '\u00a0', '\u00a0', '']);
  });
  it('圧縮が落ちた後に設定を替えると、知らせを消して計算し直す', async () => {
    const p = await open();
    p.source();
    await p.result();
    p.change(192);
    p.fail();
    const n = p.encodes();
    p.change(256);
    expect(p.text('#mp3-msg')).toBe('');
    expect(p.encodes()).toBe(n + 1);
    expect(p.busy()).toBe(true);
  });
  it('音源の準備が落ちたら、計算中をやめて知らせ、設定を替えると準備を頼み直す', async () => {
    const p = await open();
    p.fail();
    expect(p.busy()).toBe(false);
    expect(p.text('#mp3-msg')).toBe(CALC_FAIL);
    p.change(192);
    expect(p.sources()).toBe(2);
    expect(p.busy()).toBe(true);
    p.source();
    await p.result();
    expect(p.busy()).toBe(false);
  });
  it('頼んだ計算が無いときの失敗は、知らせない', async () => {
    const p = await open();
    p.source();
    await p.result();
    p.fail();
    expect(p.text('#mp3-msg')).toBe('');
    expect(page.cur).not.toBeNull();
  });
  it('Worker を読み込めなかったら、知らせて、入力や設定を替えても頼まない', async () => {
    const p = await open();
    p.gone();
    expect(p.busy()).toBe(false);
    expect(p.text('#mp3-msg')).toBe(CALC_GONE);
    const n = p.sources();
    p.pickSrc('drums');
    p.change(192);
    expect(p.sources()).toBe(n);
    expect(p.busy()).toBe(false);
    expect(p.text('#mp3-msg')).toBe(CALC_GONE);
  });
  it('Worker を読み込めなくなった後は、残っている結果へ設定を戻しても画面へ出さない', async () => {
    const p = await open();
    p.source();
    await p.result();
    p.gone();
    p.change();
    expect(page.cur).toBeNull();
    expect(p.text('#mp3-msg')).toBe(CALC_GONE);
  });
  it('復号に失敗したら、計算中をやめ、前の音と数値を消して知らせる', async () => {
    const p = await open();
    p.source();
    await p.result();
    p.change(192);
    p.frame();
    expect(page.cur).not.toBeNull();
    const d = holdDecode();
    await p.encoded();
    await d.reject();
    expect(p.busy()).toBe(false);
    expect(p.text('#mp3-msg')).toBe('このブラウザでは MP3 をデコードできません。');
    expect(page.cur).toBeNull();
    expect(ids.map((s) => page.text.get(s))).toEqual(['—', '—', '—', '\u00a0', '\u00a0', '\u00a0', '']);
  });
  it('復号に失敗したら、自動再生の予約を取り消し、後で結果がそろっても鳴らさない', async () => {
    const p = await open();
    p.pickSample();
    p.source();
    const d = holdDecode();
    await p.encoded();
    await d.reject();
    page.decode = null;
    p.change(192);
    await p.result();
    expect(page.played).toBe(0);
  });
  it('前の入力の復号が入力を替えた後に失敗しても、今の入力を圧縮し、知らせは出さない', async () => {
    const p = await open();
    p.source();
    const d = holdDecode();
    await p.encoded();
    p.pickSrc('drums');
    p.source();
    expect(p.encodes()).toBe(1);
    await d.reject();
    expect(p.encodes()).toBe(2);
    expect(p.text('#mp3-msg')).toBe('');
    expect(p.busy()).toBe(true);
  });
  it('復号の失敗の知らせは、入力か設定を替えると消える', async () => {
    const p = await open();
    p.source();
    const d = holdDecode();
    await p.encoded();
    await d.reject();
    page.decode = null;
    p.pickSrc('drums');
    expect(p.text('#mp3-msg')).toBe('');
    p.source();
    await p.result();
    expect(p.text('#mp3-msg')).toBe('');
    expect(page.cur).not.toBeNull();
  });
});
