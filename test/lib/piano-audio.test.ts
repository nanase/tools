/**
 * ピアノの音の出口（src/lib/acoustics/piano/audio.ts）の、計算の Worker が壊れたとき（読み込めないなど）の扱いと、
 * 計算の Worker（synth.ts）の例外の扱い
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PianoAudio } from '../../src/lib/acoustics/piano/audio';
import type { SynthIn } from '../../src/lib/acoustics/piano/synth';
import { stubAudio } from '../helpers/fake-audio';

afterEach(() => {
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

describe('ピアノの計算の Worker', () => {
  it('計算の例外は外へ出さない', async () => {
    const scope: { onmessage?: (e: { data: SynthIn }) => void } = {},
      log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('self', scope);
    vi.resetModules();
    await import('../../src/lib/acoustics/piano/synth');
    /* 設定が壊れていて、モデルを作るところで例外になる */
    expect(() => scope.onmessage?.({ data: { type: 'spec', fs: 48000 } as SynthIn })).not.toThrow();
    expect(log).toHaveBeenCalledTimes(1);
  });
});
