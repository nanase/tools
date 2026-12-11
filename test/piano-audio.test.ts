/**
 * ピアノの音の出口（src/lib/acoustics/piano/audio.ts）の、計算の Worker が壊れたとき（読み込めないなど）の扱いと、
 * それを受けるピアノのページの演奏（src/tools/piano/play.ts）の知らせ
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PianoAudio } from '../src/lib/acoustics/piano/audio';
import { createPlay, type PlayCtx } from '../src/tools/piano/play';
import { stubAudio } from './helpers/fake-audio';

const page = vi.hoisted(() => ({ texts: new Map<string, string>() }));

vi.mock('../src/lib/ui/dom', async () => {
  const dom = (await import('./helpers/fake-page')).fakeDom();
  return { ...dom, setText: (s: string, v: string) => page.texts.set(s, v) };
});
vi.mock('../src/lib/music/piece-player', () => ({ PiecePlayer: class {} }));
vi.mock('../src/lib/music/transport', async (orig) => ({ ...(await orig<object>()), Transport: class {} }));
vi.mock('../src/lib/music/auto-pause', () => ({ autoPause: () => undefined }));

let fakes: ReturnType<typeof stubAudio>;
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  fakes = stubAudio();
  page.texts.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('ピアノの計算の Worker が壊れたとき', () => {
  it('知らせて、それより後は鳴らせないと返す', async () => {
    const a = new PianoAudio(),
      onBroken = vi.fn();
    a.onBroken = onBroken;
    expect(await a.ready()).toBe(true);
    fakes.workers[0].onerror?.();
    expect(onBroken).toHaveBeenCalledTimes(1);
    expect(await a.ready()).toBe(false);
  });

  it('ピアノのページは「音を出せませんでした」を出す', async () => {
    const a = new PianoAudio();
    createPlay({ audio: a } as PlayCtx);
    await a.ready();
    fakes.workers[0].onerror?.();
    expect(page.texts.get('#snd-msg')).toBe('音を出せませんでした');
  });
});
