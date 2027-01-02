/**
 * ピアノのページの演奏（src/tools/piano/play.ts）の、計算の Worker が壊れたとき（読み込めないなど）のメッセージと、
 * 曲の準備を待つ間の操作。演奏の操作（lib/music/transport.ts）と音の出口はそのまま読み込み、
 * 画面の部品・曲の選択・AudioContext・Worker を偽物にする
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayCtx } from '../src/tools/piano/play';
import { FakeAc, stubAudio } from './helpers/fake-audio';
import { type Fake, fakeElement } from './helpers/fake-element';
import { fakeDom } from './helpers/fake-page';

/** 曲の選択がページへ知らせる操作と、画面を隠したときの自動の一時停止 */
const page = vi.hoisted(() => ({ piece: { changed: () => {}, playNew: () => {} }, pause: () => {} }));

vi.mock('../src/lib/music/piece-player', async () => {
  const { pieceOf } = await import('../src/tools/piano/score');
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
      current = () => pieceOf('');
    },
  };
});
vi.mock('../src/lib/music/auto-pause', async (orig) => ({
  ...(await orig<object>()),
  autoPause: (_: unknown, o: { pause: () => void }) => {
    page.pause = o.pause;
  },
}));

/** 曲の先頭の音にならない鍵（最低音） */
const KEY = 21;
/** 打った鍵（曲の音は含まない） */
const struck = (strike: { mock: { calls: unknown[][] } }) =>
  strike.mock.calls.map((c) => c[0]).filter((k) => k === KEY);

/** たまった処理と、ms 後までのタイマーを済ませる */
const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

/** 演奏の部分を作る。hold なら、返す release を呼ぶまで音の準備が終わらない。settled は計算と時計が落ち着くまでの待ち */
async function openPlay(hold = false, settled: Promise<boolean> = Promise.resolve(false)) {
  const dom = fakeDom(),
    el = (s: string): Fake => dom.$(s),
    fakes = stubAudio();
  vi.doMock('../src/lib/ui/dom', () => ({
    ...dom,
    setText: (s: string, v: string) => {
      el(s).textContent = v;
    },
  }));
  let release = () => {};
  const gate = hold
    ? new Promise<void>((r) => {
        release = r;
      })
    : Promise.resolve();
  vi.stubGlobal(
    'AudioContext',
    class extends FakeAc {
      override readonly audioWorklet = { addModule: () => gate };
    },
  );
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
    },
  );
  const { pieceOf } = await import('../src/tools/piano/score');
  el('#piece').value = pieceOf('').v;
  el('#tp-tk').querySelectorAll = () => [fakeElement(), fakeElement()];
  const { PianoAudio } = await import('../src/lib/acoustics/piano/audio'),
    { createPlay } = await import('../src/tools/piano/play'),
    value = (v: string) => ({ value: v }),
    none = () => undefined;
  /* 偽の Worker は返事をしない。返事を待つところは、音の準備がsettled が終わるまで続く */
  vi.spyOn(PianoAudio.prototype, 'settle').mockImplementation(() => settled);
  const play = createPlay({
    S: { last: 60, lastV: null, held: new Set() },
    V: { vel: 2.5, tempo: 100 },
    audio: new PianoAudio(),
    keys: fakeElement(),
    nowS: () => 0,
    qv: (v: number) => v,
    ped: value('auto'),
    pv: value('auto'),
    thump: value('1'),
    livePedal: () => false,
    softOn: () => false,
    sdOf: () => 0,
    table: none,
    results: none,
    boardView: none,
    renderOut: none,
  } as unknown as PlayCtx);
  /* 曲の読み込み（演奏の位置の欄ができると、演奏できる） */
  await play.showLine();
  return {
    play,
    el,
    release: () => release(),
    crash: () => fakes.workers[0].onerror?.(),
    click: async () => {
      el('#tp-pp').fire('click');
      await wait();
    },
    /** 演奏の位置の欄をキーで末尾へ動かす */
    toEnd: async () => {
      el('#tp-trk').fire('keydown', { key: 'End', preventDefault: () => undefined });
      await wait(500);
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ピアノの計算の Worker が壊れたとき', () => {
  it('曲をやめて「音を出せませんでした」を出す', async () => {
    const p = await openPlay();
    await p.click();
    expect(p.play.playing()).toBe(true);
    p.crash();
    expect(p.play.playing()).toBe(false);
    expect(p.el('#snd-msg').textContent).toBe('音を出せませんでした。');
  });
});

describe('ピアノの曲の準備を待つ間の操作', () => {
  it('位置を動かしたら、動かした先から弾く', async () => {
    const p = await openPlay(true);
    await p.click();
    await p.toEnd();
    const to = p.play.transport.at;
    expect(to).toBeGreaterThan(0);
    p.release();
    await wait();
    expect(p.play.playing()).toBe(true);
    expect(p.play.transport.at).toBe(to);
  });

  it('押し直したら始めない', async () => {
    const p = await openPlay(true);
    await p.click();
    await p.click();
    p.release();
    await wait();
    expect(p.play.playing()).toBe(false);
  });

  it('パートを選び直したら、選び直す前の曲は始めない', async () => {
    const p = await openPlay(true);
    await p.click();
    page.piece.changed();
    await wait();
    p.release();
    await wait();
    expect(p.play.playing()).toBe(false);
  });

  it('手で鍵を打っても、取りやめない', async () => {
    const p = await openPlay(true);
    await p.click();
    void p.play.press(60);
    p.release();
    await wait();
    expect(p.play.playing()).toBe(true);
  });

  it('画面の鍵を押しても、弾き始めた曲の頭に重ねない（演奏中の画面の鍵と同じ）', async () => {
    const p = await openPlay(true),
      { PianoAudio } = await import('../src/lib/acoustics/piano/audio'),
      strike = vi.spyOn(PianoAudio.prototype, 'strike').mockResolvedValue({} as never);
    await p.click();
    void p.play.press(KEY);
    p.release();
    await wait();
    expect(p.play.playing()).toBe(true);
    expect(struck(strike)).toEqual([]);
  });

  it('待つのをやめたら、画面の鍵は鳴らせる', async () => {
    const p = await openPlay(true),
      { PianoAudio } = await import('../src/lib/acoustics/piano/audio'),
      strike = vi.spyOn(PianoAudio.prototype, 'strike').mockResolvedValue({} as never);
    await p.click();
    await p.click();
    void p.play.press(KEY);
    p.release();
    await wait();
    expect(p.play.playing()).toBe(false);
    expect(struck(strike)).toEqual([KEY]);
  });
});

describe('ピアノの計算と音の時計が落ち着くまでの待ち', () => {
  /** 準備が終わらないまま曲を弾き始めたところ。頼んだ打鍵の時刻の列と、準備を終える口 */
  async function start() {
    let settle = (_: boolean) => {};
    const p = await openPlay(false, new Promise((r) => (settle = r))),
      { PianoAudio } = await import('../src/lib/acoustics/piano/audio'),
      strike = vi.spyOn(PianoAudio.prototype, 'strike').mockResolvedValue({} as never);
    let now = 0;
    vi.spyOn(PianoAudio.prototype, 'now').mockImplementation(() => now);
    await p.click();
    return {
      ...p,
      settle,
      at: () => strike.mock.calls.map((c) => c[5] as number),
      /** 音の時計とタイマーを s 秒進める */
      pass: async (s: number) => {
        for (let i = 0; i < Math.round(s / 0.04); i++) {
          now += 0.04;
          await wait(40);
        }
      },
    };
  }

  it('待つ間は打鍵を頼まず、終わってから時計を始める（待った分の打鍵をまとめて頼まない）', async () => {
    const p = await start();
    await p.pass(3);
    expect(p.at()).toEqual([]);
    expect(p.play.playing()).toBe(false);
    p.settle(false);
    await wait();
    expect(p.play.playing()).toBe(true);
    await p.pass(1);
    const at = p.at();
    expect(at.length).toBeGreaterThan(3);
    /* 初めの打鍵は、準備が終わった 3 秒より後 */
    expect(at[0]).toBeGreaterThan(3.2);
    /* 前奏曲の分散和音は等間隔（揺らぎは小さい） */
    const gaps = at.slice(1).map((t, i) => t - at[i]);
    for (const g of gaps) expect(Math.abs(g - gaps[0])).toBeLessThan(0.03);
  });

  it('時計がすぐ落ち着いたら、鳴り始めるまでの待ちを短くする', async () => {
    const p = await start();
    p.settle(true);
    await wait();
    expect(p.at()[0]).toBeGreaterThan(0.1);
    expect(p.at()[0]).toBeLessThan(0.2);
  });

  it('待つ間に自動の一時停止（画面を隠した・音を止められた）が来たら、始めない', async () => {
    const p = await start();
    page.pause();
    p.settle(true);
    await p.pass(1);
    expect(p.play.playing()).toBe(false);
    await p.click();
    await wait();
    expect(p.play.playing()).toBe(true);
  });

  it('待つ間に位置を動かしたら、動かした先の打鍵を用意し直す', async () => {
    const p = await start(),
      { PianoAudio } = await import('../src/lib/acoustics/piano/audio'),
      settle = vi.mocked(PianoAudio.prototype.settle),
      keys = (i: number) => settle.mock.calls[i][0].map((b) => b.key);
    await p.toEnd();
    p.settle(true);
    await wait();
    expect(settle.mock.calls.map((c) => c[1] ?? false)).toEqual([false, true]);
    expect(keys(1)).not.toEqual(keys(0));
    expect(p.play.playing()).toBe(true);
  });

  it('待つ間に押し直したら、始めない', async () => {
    const p = await start();
    await p.click();
    p.settle(true);
    await p.pass(1);
    expect(p.play.playing()).toBe(false);
    expect(p.at()).toEqual([]);
  });
});
