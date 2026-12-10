/**
 * ヴァイオリンの音の出口（src/tools/violin/audio.ts）の、曲の演奏中の印の試験。
 * 演奏中の間は、鳴らさない間に AudioContext を止めるタイマーが止めない。
 * 計算の Worker（synth.ts）が曲を始められないときは、印を下ろせるように知らせる
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ViolinAudio } from '../src/tools/violin/audio';
import type { Piece, PieceData } from '../src/tools/violin/score';
import type { SynthIn } from '../src/tools/violin/synth';
import { stubAudio } from './helpers/fake-audio';

let fakes: ReturnType<typeof stubAudio>;

beforeEach(() => {
  vi.useFakeTimers();
  fakes = stubAudio();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ヴァイオリンの曲の演奏中の印', () => {
  const start = async () => {
    const a = new ViolinAudio();
    await a.ready();
    a.playPiece({} as Piece, {} as PieceData, 'plain', 1, null);
    return { a, ac: fakes.acs[0], worker: fakes.workers[0] };
  };

  it('曲を始めた知らせが届く前でも、AudioContext を止めない', async () => {
    const { ac } = await start();
    vi.advanceTimersByTime(90000);
    expect(ac.suspend).not.toHaveBeenCalled();
  });

  it('曲が終わった知らせのあとは、止める', async () => {
    const { ac, worker } = await start();
    worker.onmessage?.({ data: { type: 'done' } });
    vi.advanceTimersByTime(30000);
    expect(ac.suspend).toHaveBeenCalledTimes(1);
  });

  it('曲を始められなかった知らせのあとは、止める', async () => {
    const { ac, worker } = await start();
    worker.onmessage?.({ data: { type: 'error', msg: 'x' } });
    vi.advanceTimersByTime(30000);
    expect(ac.suspend).toHaveBeenCalledTimes(1);
  });

  it('演奏中の曲の途中の error では、止めない', async () => {
    const { ac, worker } = await start();
    worker.onmessage?.({ data: { type: 'piece', v: 'x', dur: 100, b0: 0, b1: 1 } });
    worker.onmessage?.({ data: { type: 'error', msg: 'x' } });
    vi.advanceTimersByTime(90000);
    expect(ac.suspend).not.toHaveBeenCalled();
  });

  it('曲を頼んだあとで Worker の読み込みに失敗したら、止める', async () => {
    const { ac, worker } = await start();
    worker.onerror?.();
    vi.advanceTimersByTime(30000);
    expect(ac.suspend).toHaveBeenCalledTimes(1);
  });

  it('Worker の読み込みに失敗したあとで曲を頼んでも、止める', async () => {
    const a = new ViolinAudio();
    await a.ready();
    fakes.workers[0].onerror?.();
    a.playPiece({} as Piece, {} as PieceData, 'plain', 1, null);
    vi.advanceTimersByTime(30000);
    expect(fakes.acs[0].suspend).toHaveBeenCalledTimes(1);
  });

  it('壊れた Worker から曲を始めた知らせが届いても、止める', async () => {
    const a = new ViolinAudio();
    await a.ready();
    const worker = fakes.workers[0];
    worker.onerror?.();
    a.playPiece({} as Piece, {} as PieceData, 'plain', 1, null);
    worker.onmessage?.({ data: { type: 'piece', v: 'x', dur: 100, b0: 0, b1: 1 } });
    vi.advanceTimersByTime(30000);
    expect(fakes.acs[0].suspend).toHaveBeenCalledTimes(1);
  });

  it('曲をやめたあとは、止める', async () => {
    const { a, ac } = await start();
    a.stopPiece();
    vi.advanceTimersByTime(30000);
    expect(ac.suspend).toHaveBeenCalledTimes(1);
  });
});

describe('ヴァイオリンの計算の Worker', () => {
  it('初期化に失敗したあとで曲を頼まれたら、同じ理由の error を返す', async () => {
    const scope: { onmessage?: (e: { data: SynthIn }) => void } = {},
      post = vi.fn();
    vi.stubGlobal('self', scope);
    vi.stubGlobal('postMessage', post);
    vi.resetModules();
    await import('../src/tools/violin/synth');
    /* 胴が壊れていて、初期化が例外になる */
    scope.onmessage?.({ data: { type: 'init', fs: 48000 } as SynthIn });
    expect(post).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'error' }));
    const failed = post.mock.lastCall?.[0];
    post.mockClear();
    scope.onmessage?.({ data: { type: 'piece' } as SynthIn });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenLastCalledWith(failed);
  });

  it('初期化の前のほかの知らせには、何も返さない', async () => {
    const scope: { onmessage?: (e: { data: SynthIn }) => void } = {},
      post = vi.fn();
    vi.stubGlobal('self', scope);
    vi.stubGlobal('postMessage', post);
    vi.resetModules();
    await import('../src/tools/violin/synth');
    scope.onmessage?.({ data: { type: 'stopPiece' } });
    scope.onmessage?.({ data: { type: 'mute' } });
    expect(post).not.toHaveBeenCalled();
  });
});
