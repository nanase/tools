/**
 * ヴァイオリンの音の出口（src/tools/violin/audio.ts）の、曲の演奏中の印の試験。
 * 演奏中の間は、鳴らさない間に AudioContext を止めるタイマーが止めない
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ViolinAudio } from '../src/tools/violin/audio';
import type { Piece, PieceData } from '../src/tools/violin/score';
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

  it('曲をやめたあとは、止める', async () => {
    const { a, ac } = await start();
    a.stopPiece();
    vi.advanceTimersByTime(30000);
    expect(ac.suspend).toHaveBeenCalledTimes(1);
  });
});
