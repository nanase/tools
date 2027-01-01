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
import { FakeWorker, stubAudio } from '../helpers/fake-audio';
import { blow, boardBuf, boardOf, freeKeys, specOf } from '../piano-helpers';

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
      server.urls.push(url);
      const name = /([\w-]+)\.bin$/.exec(url)?.[1] ?? '';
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
  /** synth.ts を読み込み、送る・届いたものを見るための口 */
  async function synth() {
    const scope: { onmessage?: (e: { data: SynthIn }) => void } = {},
      toWorklet: PnMsg[] = [],
      toMain: SynthOut[] = [];
    /* 手の空いた間に進める計算（setTimeout）は動かさない */
    vi.useFakeTimers();
    vi.stubGlobal('self', scope);
    vi.stubGlobal('postMessage', (m: SynthOut) => toMain.push(m));
    vi.resetModules();
    await import('../../src/lib/acoustics/piano/synth');
    const send = (m: SynthIn) => scope.onmessage?.({ data: m });
    send({ type: 'port', port: { postMessage: (m: PnMsg) => toWorklet.push(m) } as unknown as MessagePort });
    return { send, toWorklet, toMain };
  }
  it('計算の例外は外へ出さず、そのあとの設定と打鍵は通る', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined),
      { send, toWorklet, toMain } = await synth();
    /* 表が壊れていて、響板を作るところで例外になる */
    expect(() => send({ type: 'spec', spec: specOf(), board: {} as BoardData, fs: 48000 })).not.toThrow();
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
});
