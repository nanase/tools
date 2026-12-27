/**
 * ヴァイオリンのページの、曲と弓の失敗の扱いと、曲の準備を待つ間の操作。
 * エントリポイント（client.ts）と演奏の操作（lib/music/transport.ts）・音の出口（audio.ts）はそのまま読み込み、
 * 画面の部品・図・AudioContext・Worker だけを偽物にする
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Frame } from '../src/tools/violin/player';
import type { SynthIn } from '../src/tools/violin/synth';
import { FakeAc, FakeWorker, stubAudio } from './helpers/fake-audio';
import { type Fake, fakeElement } from './helpers/fake-element';
import { fakeDom } from './helpers/fake-page';

const page = vi.hoisted(() => ({
  /** 図へ渡した最後の状態と、図の弦を押す操作 */
  view: null as null | { a: number[]; c: number[]; bowing: boolean },
  press: (_si: number, _n: number | null) => {},
  /** 曲の選択がページへ知らせる操作と、パートを選んでいるか */
  piece: { changed: () => {}, playNew: () => {} },
  noPart: false,
  /** 選んでいる曲を読む処理が例外になる（弾き始めの途中で例外になる場面を作る） */
  throwPart: false,
}));
/** ページの要素（開くたびに作り直す） */
let el: (s: string) => Fake;
/** lib/ui/dom の代わりを置く。書いた文字は要素に残す */
function mockDom(): void {
  const dom = fakeDom();
  el = dom.$;
  vi.doMock('../src/lib/ui/dom', () => ({
    ...dom,
    setText: (s: string, v: string) => {
      el(s).textContent = v;
    },
    setHtml: (s: string, v: string) => {
      el(s).innerHTML = v;
    },
  }));
}

vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/audio/room-panel', () => ({ bindRoom: () => () => undefined }));
vi.mock('../src/lib/music/auto-pause', () => ({ autoPause: () => undefined }));
vi.mock('../src/lib/ui/scope-input', () => ({ bindWindowCursor: () => undefined }));
vi.mock('../src/lib/ui/theme', () => ({ onThemeChange: () => undefined, cssVars: () => () => '' }));
vi.mock('../src/lib/acoustics/wave-view', () => ({
  WaveView: class {
    box = { open: false, addEventListener: () => undefined };
    show(): void {}
    set(): void {}
  },
}));
vi.mock('../src/lib/music/midi', async (orig) => ({
  ...(await orig<object>()),
  MidiBox: class {},
}));
vi.mock('../src/lib/music/piece-player', async () => {
  const { PIECES } = await import('../src/tools/violin/score');
  return {
    PiecePlayer: class {
      file = null;
      revision = 0;
      constructor(o: { changed: () => void; playNew: () => void }) {
        page.piece = {
          changed: () => {
            this.revision++;
            o.changed();
          },
          playNew: o.playNew,
        };
      }
      current = () => {
        if (page.throwPart) throw new Error('x');
        return page.noPart ? null : PIECES[0];
      };
    },
  };
});
vi.mock('../src/lib/ui/param', () => ({
  ParamGroup: class {
    constructor(defs: { k: string; v: number }[], f: (v: Record<string, number>) => void) {
      const v = Object.fromEntries(defs.map((d) => [d.k, d.v]));
      this.get = (k: string) => v[k];
      f(v);
    }
    get: (k: string) => number;
    list = (): number[] => [];
  },
}));
vi.mock('../src/lib/ui/choice', () => ({
  choice: (name: string) => {
    const first: Record<string, string> = { view: 'top', nv: 'slow', dir: '1', lv: '3', expr: 'plain' };
    const c = {
      value: first[name] ?? '1',
      set: (v: string) => {
        c.value = v;
      },
    };
    return c;
  },
}));
vi.mock('../src/tools/violin/figure', () => ({
  ViolinFigure: class {
    constructor(_a: unknown, _b: unknown, _c: unknown, o: { onPress: (si: number, n: number | null) => void }) {
      page.press = o.onPress;
    }
    setMode(): void {}
    setExag(): void {}
    setSlow(): void {}
    draw(v: { a: number[]; c: number[]; bowing: boolean }): void {
      page.view = v;
    }
  },
}));

const NO_SOUND = '音を出せませんでした。';
const text = (s: string) => el(s).textContent;
/** たまった処理と、ms 後までのタイマーを済ませる */
const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

/** 偽のタイマーに替える前の setTimeout */
const realSetTimeout = globalThis.setTimeout;
/** run の間に起きた、受け取る人のいない失敗を集める（vitest の報告の代わりに受け取る） */
async function collectRejections(run: () => Promise<void>): Promise<unknown[]> {
  const seen: unknown[] = [],
    saved = process.listeners('unhandledRejection');
  process.removeAllListeners('unhandledRejection');
  process.on('unhandledRejection', (e) => seen.push(e));
  try {
    await run();
    /* 受け取る人のいない失敗は、タスクが 1 周してから知らされる */
    await new Promise<void>((ok) => realSetTimeout(ok, 0));
  } finally {
    process.removeAllListeners('unhandledRejection');
    for (const f of saved) process.on('unhandledRejection', f);
  }
  return seen;
}
/** ページを開く。hold なら、返す release（できる）か refuse（失敗する）を呼ぶまで音の準備が終わらない */
async function openPage(hold = false) {
  mockDom();
  const { workers } = stubAudio();
  let release = () => {},
    refuse = () => {};
  const gate = hold
    ? new Promise<void>((ok, ng) => {
        release = () => ok();
        refuse = () => ng(new Error('x'));
      })
    : Promise.resolve();
  vi.stubGlobal(
    'AudioContext',
    class extends FakeAc {
      override readonly audioWorklet = { addModule: () => gate };
    },
  );
  const sent: SynthIn[] = [];
  vi.spyOn(FakeWorker.prototype, 'postMessage').mockImplementation((m?: SynthIn) => {
    if (m) sent.push(m);
  });
  let tick = () => {};
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => {
    tick = f;
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
    },
  );
  /* client.ts は synth.ts から定数を読むので、Worker の側の self も要る */
  vi.stubGlobal('self', {});
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('location', { pathname: '/tools/violin/' });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal('addEventListener', () => undefined);
  const { PIECES } = await import('../src/tools/violin/score');
  el('#piece').value = PIECES[0].v;
  el('#tp-tk').querySelectorAll = () => [fakeElement(), fakeElement()];
  await import('../src/tools/violin/client');
  /* 曲の読み込み（演奏の位置の欄ができると、演奏できる） */
  await vi.dynamicImportSettled();
  await wait();
  const pieces = () => sent.filter((m) => m.type === 'piece');
  return {
    release: () => release(),
    refuse: () => refuse(),
    sent,
    pieces,
    manuals: () => sent.flatMap((m) => (m.type === 'manual' ? [m.m] : [])),
    tell: (data: object) => workers[0].onmessage?.({ data }),
    crash: () => workers[0].onerror?.(),
    tick: () => tick(),
    play: async () => {
      el('#tp-pp').fire('click');
      await wait();
    },
    /** 演奏の位置の欄をキーで動かす */
    seek: async (key: string) => {
      el('#tp-trk').fire('keydown', { key, preventDefault: () => undefined });
      await wait(500);
    },
    press: async () => {
      page.press(1, null);
      await wait();
    },
  };
}

const frame: Frame = {
  at: 0,
  c: [0, 1, 0, 0],
  n: [76, 71, 62, 55],
  a: [0, 1e-3, 0, 0],
  b: [0.1, 0.1, 0.1, 0.1],
  f: [0, 0.8, 0, 0],
  vb: 0.3,
  pos: 0.3,
  beat: null,
  done: false,
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  page.view = null;
  page.noPart = false;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('曲と弓の失敗', () => {
  it('曲を始められなかったら、演奏中の表示を下ろして知らせる', async () => {
    const p = await openPage();
    await p.play();
    expect(text('#tp-stT')).toBe('演奏中');
    const [m] = p.pieces();
    p.tell({ type: 'error', msg: 'x', id: m.type === 'piece' && m.id });
    expect(text('#tp-stT')).toBe('');
    expect(text('#snd-msg')).toBe(NO_SOUND);
  });

  it('弓を当てたまま始めた曲が始まらなかったら、弓を離す', async () => {
    const p = await openPage();
    await p.press();
    await p.play();
    const [m] = p.pieces();
    p.tell({ type: 'error', msg: 'x', id: m.type === 'piece' && m.id });
    expect(p.manuals().at(-1)?.strings).toEqual([]);
  });

  it.each([
    ['始められなかったら', { type: 'error', msg: 'x', id: 1 }],
    ['始める前に壊れたら', { type: 'error', msg: 'x', fatal: true }],
  ])('弓を当てたまま頼んだ曲が%s、「弾いています」を残さない', async (_, told) => {
    const p = await openPage();
    await p.press();
    await p.play();
    p.tell(told);
    expect(text('#vf-live')).not.toContain('弾いています');
  });

  it('演奏の途中で Worker が壊れたら、図の弦の振れと音名を消す', async () => {
    const p = await openPage();
    await p.play();
    p.tell({ type: 'frames', frames: [frame] });
    p.tick();
    expect(page.view?.a).toEqual(frame.a);
    expect(el('#vf-note').innerHTML).toContain('A 線');
    p.crash();
    p.tick();
    expect(page.view).toMatchObject({ a: [0, 0, 0, 0], c: [0, 0, 0, 0], bowing: false });
    expect(el('#vf-note').innerHTML).toBe('');
    expect(text('#snd-msg')).toBe(NO_SOUND);
  });

  it('初期化に失敗したら「弾いています」を下ろし、弦を押し直しても知らせを残す', async () => {
    const p = await openPage();
    await p.press();
    expect(text('#vf-live')).toContain('弾いています');
    p.tell({ type: 'error', msg: 'x', fatal: true });
    expect(text('#vf-live')).toBe('弓を離しました');
    expect(text('#snd-msg')).toBe(NO_SOUND);
    await p.press();
    expect(text('#vf-live')).toBe('弓を離しました');
    expect(text('#snd-msg')).toBe(NO_SOUND);
  });
});

describe('曲の準備を待つ間の操作', () => {
  it('操作しなければ、曲の先頭から弾く', async () => {
    const p = await openPage(true);
    await p.play();
    p.release();
    await wait();
    expect(p.pieces()).toMatchObject([{ beat: null }]);
  });

  it('手で弾いたら、曲を始めない', async () => {
    const p = await openPage(true);
    await p.play();
    await p.press();
    p.release();
    await wait();
    expect(p.pieces()).toEqual([]);
    expect(text('#tp-stT')).not.toBe('演奏中');
    expect(p.manuals().at(-1)?.strings).not.toEqual([]);
  });

  it('位置を動かしたら、動かした先から弾く', async () => {
    const p = await openPage(true);
    await p.play();
    await p.seek('End');
    p.release();
    await wait();
    const [m] = p.pieces();
    expect(m.type === 'piece' && m.beat).toBeGreaterThan(0);
    expect(p.pieces()).toHaveLength(1);
  });

  it('押し直したら始めず、もう一度押すと始める', async () => {
    const p = await openPage(true);
    await p.play();
    await p.play();
    p.release();
    await wait();
    expect(p.pieces()).toEqual([]);
    await p.play();
    expect(p.pieces()).toHaveLength(1);
  });

  it('取りやめた弾き始めは、音の準備に失敗しても知らせない', async () => {
    const p = await openPage(true);
    await p.play();
    await p.play();
    p.refuse();
    await wait();
    expect(text('#snd-msg')).not.toBe(NO_SOUND);
  });

  it('パートを選び直したら、選び直す前の曲は始めない', async () => {
    const p = await openPage(true);
    await p.play();
    page.piece.changed();
    p.release();
    await wait();
    expect(p.pieces()).toEqual([]);
  });

  it('曲を選び直したら、押し直しとみなさず、選んだ曲を始める', async () => {
    const p = await openPage(true);
    await p.play();
    page.piece.changed();
    page.piece.playNew();
    await wait();
    p.release();
    await wait();
    expect(p.pieces()).toHaveLength(1);
  });

  it('弾けなかったあとに押し直すと、また始める', async () => {
    const p = await openPage();
    page.noPart = true;
    await p.play();
    page.noPart = false;
    await p.play();
    expect(p.pieces()).toHaveLength(1);
  });

  it('弾き始めの途中で例外になっても、待ちを終える（次に押すと始まる）', async () => {
    const p = await openPage();
    page.throwPart = true;
    /* 例外はページの操作の外へ漏れる（unhandledRejection）ので、試験が受け取る */
    const thrown = await collectRejections(() => p.play());
    expect(thrown).toHaveLength(1);
    page.throwPart = false;
    await p.play();
    expect(p.pieces()).toHaveLength(1);
  });

  it('弓を当ててすぐ離したら、「弾いています」を出さない', async () => {
    const p = await openPage(true);
    await p.press();
    el('#liftBtn').fire('click');
    p.release();
    await wait();
    expect(text('#vf-live')).toBe('弓を離しました');
  });
});
