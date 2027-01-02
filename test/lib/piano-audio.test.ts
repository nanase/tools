/**
 * ピアノの音の出口（src/lib/acoustics/piano/audio.ts）の、響板の表の読み込みと、計算の Worker が壊れたとき（読み込めないなど）の扱い、
 * 計算の Worker（synth.ts）が音を出すスレッドへ渡すもの
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PianoAudio } from '../../src/lib/acoustics/piano/audio';
import type { BoardData } from '../../src/lib/acoustics/piano/board-data';
import type { PianoSpec } from '../../src/lib/acoustics/piano/model';
import type { SynthIn, SynthOut } from '../../src/lib/acoustics/piano/synth';
import type { PnMsg } from '../../src/lib/acoustics/piano/worklet';
import { FakeAc, FakeWorker, stubAudio } from '../helpers/fake-audio';
import { blow, boardBuf, boardOf, freeKeys, rigOf, specOf } from '../piano-helpers';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ピアノの計算の Worker が壊れたとき', () => {
  it('知らせて、それより後は鳴らせないと返す', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const fakes = stubAudio(),
      a = new PianoAudio(),
      onBroken = vi.fn();
    a.onBroken = onBroken;
    expect(await a.ready()).toBe(true);
    fakes.workers[0].onerror?.();
    expect(onBroken).toHaveBeenCalledTimes(1);
    expect(await a.ready()).toBe(false);
  });
});

describe('響板の表の読み込み', () => {
  /** 表の置き場所の代わり。ok の間だけ返す */
  const server = { ok: true, urls: [] as string[] };
  /** 読み込んだ表の覚えがない状態の PianoAudio */
  async function open() {
    vi.resetModules();
    const { PianoAudio: Fresh } = await import('../../src/lib/acoustics/piano/audio');
    const a = new Fresh(),
      loaded: string[] = [],
      failed = vi.fn();
    a.onBoard = (spec) => loaded.push(spec.type.v);
    a.onBoardFail = failed;
    return { a, loaded, failed };
  }
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    stubAudio();
    server.ok = true;
    server.urls = [];
    vi.stubGlobal('fetch', (url: string) => {
      const name = /([\w-]+)\.bin$/.exec(url)?.[1];
      /* ワークレットのファイルの先読み */
      if (!name) return Promise.resolve(new Response(''));
      server.urls.push(url);
      return Promise.resolve(server.ok ? new Response(boardBuf(name)) : new Response('', { status: 404 }));
    });
  });

  it('読み込めなければ ready() は false で、次の ready() で読み直す', async () => {
    const { a, loaded, failed } = await open();
    server.ok = false;
    a.setSpec(specOf());
    expect(await a.ready()).toBe(false);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(a.current()).toBeNull();
    server.ok = true;
    expect(await a.ready()).toBe(true);
    expect(loaded).toEqual(['concert']);
    expect(server.urls.length).toBe(2);
    expect(a.current()?.spec.type.v).toBe('concert');
  });
  it('壊れた表も、読み込めないのと同じに扱う', async () => {
    const { a, failed } = await open();
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('<!doctype html><title>x</title>')));
    a.setSpec(specOf());
    expect(await a.ready()).toBe(false);
    expect(failed).toHaveBeenCalledTimes(1);
  });
  it('続けて替えると、最後のピアノだけを使う', async () => {
    const { a, loaded } = await open();
    a.setSpec(specOf('concert'));
    a.setSpec(specOf('grand'));
    expect(await a.ready()).toBe(true);
    expect(loaded).toEqual(['grand']);
    expect(a.current()?.spec.type.v).toBe('grand');
  });
  it('同じ種類のピアノの表は 1 度だけ読み、計算の Worker へも 1 度だけ送る', async () => {
    const { a, loaded } = await open(),
      post = vi.spyOn(FakeWorker.prototype, 'postMessage');
    a.setSpec(specOf());
    await a.ready();
    a.setSpec(specOf('concert', 3));
    await a.ready();
    expect(server.urls).toEqual([expect.stringMatching(/piano\/concert\.bin$/)]);
    expect(loaded).toEqual(['concert', 'concert']);
    const specs = (post.mock.calls as unknown as [SynthIn][]).flatMap(([m]) => (m.type === 'spec' ? [m] : []));
    expect(specs.map((m) => m.board !== undefined)).toEqual([true, false]);
    expect(specs.map((m) => m.spec.unison)).toEqual([1, 3]);
  });
  it('Worker を作れなければ、主スレッドで計算して鳴らす。表を読み込むまでは鳴らせない', async () => {
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new Error('no worker');
        }
      },
    );
    const { a } = await open(),
      hit = () => a.strike(60, 3, false, 1, freeKeys([60]));
    await expect(hit()).rejects.toThrow();
    a.setSpec(specOf());
    expect(await a.ready()).toBe(true);
    expect((await hit()).key).toBe(60);
    a.suspend();
  });

  describe('鳴らす操作の前の準備', () => {
    /** 計算の Worker へ送ったもの */
    const sent = () => {
      const post = vi.spyOn(FakeWorker.prototype, 'postMessage');
      return () => (post.mock.calls as unknown as [SynthIn][]).map(([m]) => m);
    };
    it('表を読み込んだら、AudioContext を作らずにピアノの計算を始める。鳴らすときは作り直さない', async () => {
      const fakes = stubAudio(),
        { a, loaded } = await open(),
        got = sent();
      a.setSpec(specOf());
      await vi.waitFor(() => expect(loaded).toEqual(['concert']));
      expect(fakes.acs).toEqual([]);
      expect(got().map((m) => m.type)).toEqual(['spec']);
      expect(got()[0]).toMatchObject({ fs: 48000 });
      await a.ready();
      expect(fakes.workers.length).toBe(1);
      expect(got().map((m) => m.type)).toEqual(['spec', 'port']);
    });
    it('装置の標本化周波数が見込みと違えば、つなぐ前に、正しい値で響板から作り直させる', async () => {
      const { a, loaded } = await open(),
        got = sent();
      vi.stubGlobal(
        'AudioContext',
        class extends FakeAc {
          override readonly sampleRate = 44100;
        },
      );
      a.setSpec(specOf());
      await vi.waitFor(() => expect(loaded).toEqual(['concert']));
      await a.ready();
      expect(got().map((m) => (m.type === 'spec' ? [m.fs, m.board !== undefined] : m.type))).toEqual([
        [48000, true],
        [44100, true],
        'port',
      ]);
    });
    it('スマートフォンとタブレットでは、32 kHz で準備する', async () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      const { a, loaded } = await open(),
        got = sent();
      a.setSpec(specOf());
      await vi.waitFor(() => expect(loaded).toEqual(['concert']));
      expect(got()[0]).toMatchObject({ type: 'spec', fs: 32000 });
    });
    it('鳴らす操作の前に Worker が壊れたら、知らせずに、鳴らすときに作り直す', async () => {
      const fakes = stubAudio(),
        { a, loaded } = await open(),
        onBroken = vi.fn();
      a.onBroken = onBroken;
      a.setSpec(specOf());
      await vi.waitFor(() => expect(loaded).toEqual(['concert']));
      fakes.workers[0].onerror?.();
      expect(onBroken).not.toHaveBeenCalled();
      const got = sent();
      expect(await a.ready()).toBe(true);
      expect(fakes.workers.length).toBe(2);
      expect(got().map((m) => m.type)).toEqual(['spec', 'port']);
    });
  });

  describe('曲を弾き始める前の待ち（settle）', () => {
    /** 鳴らせる状態にして、settle を始める。時計は等速で進む */
    async function begin() {
      const fakes = stubAudio(),
        { a } = await open(),
        /* open() がモジュールを読み直すので、時計も読み直したものを固定する */
        { setPerfSource } = await import('../../src/lib/num/clock');
      a.setSpec(specOf());
      await a.ready();
      vi.useFakeTimers();
      setPerfSource(() => performance.now());
      const t0 = performance.now(),
        post = vi.spyOn(FakeWorker.prototype, 'postMessage'),
        end = vi.fn();
      Object.defineProperty(fakes.acs[0], 'currentTime', { get: () => (performance.now() - t0) / 1000 });
      void a.settle([blow(60, 3)]).then(end);
      await vi.advanceTimersByTimeAsync(0);
      const primes = () =>
        (post.mock.calls as unknown as [SynthIn][]).flatMap(([m]) => (m.type === 'prime' ? [m.id] : []));
      return {
        a,
        fakes,
        end,
        primes,
        answer: (id: number) => {
          fakes.workers[0].onmessage?.({ data: { type: 'primed', id } });
          fakes.nodes[0].port.onmessage?.({ data: id });
        },
        pass: (ms: number) => vi.advanceTimersByTimeAsync(ms),
      };
    }
    it('計算の返事と時計の落ち着きを待つ。2 回目からは待たない', async () => {
      const s = await begin();
      await s.pass(3000);
      expect(s.end).not.toHaveBeenCalled();
      s.answer(s.primes()[0]);
      await s.pass(200);
      expect(s.end).toHaveBeenCalledWith(true);
      await s.a.settle([]);
      expect(s.primes().length).toBe(1);
    });
    it('ピアノを替えたら、次の弾き始めでもう一度待つ', async () => {
      const s = await begin();
      s.answer(s.primes()[0]);
      await s.pass(200);
      s.a.setSpec(specOf('concert', 3));
      await s.pass(0);
      void s.a.settle([]);
      await s.pass(0);
      expect(s.primes().length).toBe(2);
    });
    it('待つ間にピアノを替えたら、替えたピアノの用意も待つ', async () => {
      const s = await begin();
      await s.pass(100);
      s.a.setSpec(specOf('concert', 3));
      await s.pass(0);
      s.answer(s.primes()[0]);
      await s.pass(3000);
      expect(s.end).not.toHaveBeenCalled();
      expect(s.primes().length).toBe(2);
      s.answer(s.primes()[1]);
      await s.pass(200);
      expect(s.end).toHaveBeenCalledWith(true);
    });
    it('替えたピアノの響板を読み込んでいる間に前の返事が来ても、終えない', async () => {
      const s = await begin();
      let load = () => {};
      vi.stubGlobal('fetch', () => new Promise((ok) => (load = () => ok(new Response(boardBuf('grand'))))));
      s.a.setSpec(specOf('grand'));
      s.answer(s.primes()[0]);
      await s.pass(3000);
      expect(s.end).not.toHaveBeenCalled();
      expect(s.primes().length).toBe(1);
      load();
      await vi.waitFor(() => expect(s.primes().length).toBe(2));
      s.answer(s.primes()[1]);
      await s.pass(200);
      expect(s.end).toHaveBeenCalledWith(true);
    });
    it('返事が来なければ上限で終え、次の弾き始めでもう一度待つ', async () => {
      const s = await begin();
      await s.pass(29900);
      expect(s.end).not.toHaveBeenCalled();
      await s.pass(200);
      expect(s.end).toHaveBeenCalledWith(false);
      void s.a.settle([]);
      await s.pass(0);
      expect(s.primes().length).toBe(2);
    });
    it('待つ間に Worker が壊れたら、すぐ終える', async () => {
      const s = await begin();
      s.fakes.workers[0].onerror?.();
      await s.pass(0);
      expect(s.end).toHaveBeenCalledWith(false);
    });
  });

  describe('厚さと木材を変えたとき', () => {
    const thin = { ...specOf(), board: { h: 2 / 3, fir: false } };
    /** onBoard に渡ったもの */
    async function openVary() {
      /* 求め直す計算は主スレッドで行う */
      vi.stubGlobal('self', {});
      vi.stubGlobal(
        'Worker',
        class {
          constructor() {
            throw new Error('no worker');
          }
        },
      );
      const o = await open(),
        got: { spec: PianoSpec; board: BoardData; fell: boolean }[] = [];
      o.a.onBoard = (spec, board, fell) => got.push({ spec, board, fell });
      return { ...o, got };
    }
    it('変えるための表も読み、求め直した響板で鳴らす。標準のままなら読まない', async () => {
      const { a, got } = await openVary();
      a.setSpec(specOf());
      await a.ready();
      expect(server.urls.length).toBe(1);
      a.setSpec(thin);
      expect(await a.ready()).toBe(true);
      expect(server.urls[1]).toMatch(/piano\/concert-vary\.bin$/);
      expect(got.map((g) => g.fell)).toEqual([false, false]);
      expect(got[1].board).not.toBe(got[0].board);
      expect(a.current()?.board).toBe(got[1].board);
      /* 弦の設定だけを替えたときは、求めた響板を使い回す */
      a.setSpec({ ...thin, unison: 3 });
      await a.ready();
      expect(got[2].board).toBe(got[1].board);
      expect(server.urls.length).toBe(2);
    });
    it('表を読み込めなければ、標準の響板で鳴らして、反映できなかったことを渡す', async () => {
      const { a, got, failed } = await openVary();
      a.setSpec(specOf());
      await a.ready();
      server.ok = false;
      a.setSpec(thin);
      expect(await a.ready()).toBe(true);
      expect(got.map((g) => g.fell)).toEqual([false, true]);
      expect(got[1].board).toBe(got[0].board);
      expect(a.current()?.spec.board).toBeUndefined();
      expect(failed).not.toHaveBeenCalled();
    });
    it('続けて変えると、途中の値は計算せずに最後の値だけを使う', async () => {
      const { a, got } = await openVary();
      for (const h of [0.7, 0.8, 0.9]) a.setSpec({ ...thin, board: { h, fir: true } });
      await a.ready();
      expect(got.map((g) => g.spec.board?.h)).toEqual([0.9]);
    });
  });
});

describe('ピアノの計算の Worker', () => {
  /** synth.ts を読み込み、送る・届いたものを見るための口。linked なら、音を出すスレッドとつないでおく */
  async function synth(linked = true) {
    const scope: { onmessage?: (e: { data: SynthIn }) => void } = {},
      toWorklet: PnMsg[] = [],
      toMain: Extract<SynthOut, { type: 'view' }>[] = [];
    /* 手の空いた間に進める計算（setTimeout）は動かさない */
    vi.useFakeTimers();
    vi.stubGlobal('self', scope);
    vi.stubGlobal('postMessage', (m: SynthOut) => m.type === 'view' && toMain.push(m));
    vi.resetModules();
    await import('../../src/lib/acoustics/piano/synth');
    const send = (m: SynthIn) => scope.onmessage?.({ data: m }),
      link = () =>
        send({ type: 'port', port: { postMessage: (m: PnMsg) => toWorklet.push(m) } as unknown as MessagePort });
    if (linked) link();
    return { send, link, toWorklet, toMain };
  }
  it('計算の例外は外へ出さず、そのあとの設定と打鍵は通る', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined),
      { send, toWorklet, toMain } = await synth();
    /* 表が壊れていて、響板を作るところで例外になる */
    expect(() => send({ type: 'spec', spec: specOf(), board: {} as BoardData, fs: 48000 })).not.toThrow();
    expect(() => vi.advanceTimersByTime(0)).not.toThrow();
    expect(log).toHaveBeenCalledTimes(1);
    /* ピアノがない間の打鍵は捨てる */
    send({ ...blow(60, 3), type: 'strike', id: 1, at: 0, gen: 0 });
    expect(toWorklet).toEqual([]);
    send({ type: 'spec', spec: specOf(), board: boardOf('concert'), fs: 48000 });
    send({ ...blow(60, 3), type: 'strike', id: 2, at: 0.5, gen: 4 });
    expect(toWorklet.map((m) => m.type)).toEqual(['spec', 'strike']);
    expect(toWorklet[1]).toMatchObject({ at: 0.5, gen: 4 });
    expect(toMain.map((m) => [m.type, m.id, m.view.key])).toEqual([['view', 2, 60]]);
  });
  it('ピアノを作り直すたびに番号が変わり、打鍵には計算したピアノの番号が付く。表は省けば前のものを使う', async () => {
    const { send, toWorklet } = await synth(),
      hit = () => send({ ...blow(60, 3), type: 'strike', id: 1, at: 0, gen: 0 });
    send({ type: 'spec', spec: specOf(), fs: 48000 });
    expect(toWorklet).toEqual([]);
    send({ type: 'spec', spec: specOf(), board: boardOf('concert'), fs: 48000 });
    hit();
    send({ type: 'spec', spec: specOf('concert', 3), fs: 48000 });
    hit();
    const ids = toWorklet.map((m) => (m.type === 'spec' ? m.q.id : m.type === 'strike' ? m.id : -1));
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).toBe(ids[3]);
    expect(ids[2]).not.toBe(ids[0]);
  });
  it('つなぐ前に 48 kHz から 44.1 kHz に替わったら、44.1 kHz で作ったピアノだけを渡す（音の高さがずれない）', async () => {
    const { send, link, toWorklet } = await synth(false),
      board = boardOf('concert'),
      b = blow(60, 3);
    send({ type: 'spec', spec: specOf(), board, fs: 48000 });
    vi.advanceTimersByTime(0);
    send({ type: 'spec', spec: specOf(), board, fs: 44100 });
    link();
    send({ ...b, type: 'strike', id: 1, at: 0, gen: 0 });
    expect(toWorklet.map((m) => m.type)).toEqual(['spec', 'strike']);
    const right = rigOf('concert', 44100, 1, 2),
      [spec, strike] = toWorklet;
    expect(spec).toMatchObject({ q: right.engine });
    expect(strike).toMatchObject({ h: right.strike(b).hit });
  });
  it('設定を続けて変えたら、最後のピアノだけを作る', async () => {
    const { send, toWorklet } = await synth(),
      board = boardOf('concert');
    send({ type: 'spec', spec: specOf(), board, fs: 48000 });
    for (const u of [1.5, 2, 2.5, 3]) send({ type: 'spec', spec: specOf('concert', u), fs: 48000 });
    vi.advanceTimersByTime(0);
    expect(toWorklet.map((m) => m.type)).toEqual(['spec']);
    expect(toWorklet[0]).toMatchObject({ q: rigOf('concert', 48000, 3).engine });
  });
  it('先に計算した打鍵は鳴らさず、終わりを主スレッドと音を出すスレッドへ知らせる。渡す値も変わらない', async () => {
    const { send, toWorklet } = await synth(),
      main = vi.fn(),
      b = blow(60, 3);
    send({ type: 'spec', spec: specOf(), board: boardOf('concert'), fs: 48000 });
    vi.stubGlobal('postMessage', main);
    send({ type: 'first', blows: [b] });
    send({ type: 'prime', id: 7, blows: [b, blow(64, 2)] });
    expect(toWorklet.map((m) => m.type)).toEqual(['spec', 'sync']);
    expect(toWorklet[1]).toEqual({ type: 'sync', id: 7 });
    expect(main.mock.calls).toEqual([[{ type: 'primed', id: 7 }]]);
    send({ ...b, type: 'strike', id: 8, at: 0, gen: 0 });
    expect(toWorklet[2]).toMatchObject({ type: 'strike', h: rigOf('concert', 48000).strike(b).hit });
  });
});
