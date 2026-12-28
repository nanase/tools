/** 叩いて鳴らす楽器の音（lib/audio/struck-sound.ts） */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StruckSound } from '../../src/lib/audio/struck-sound';
import { stubAudio } from '../helpers/fake-audio';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('音の出口', () => {
  it('鳴らさなくなって 30 秒たつと AudioContext を休ませ、suspend のあとは時間を数えない', async () => {
    vi.useFakeTimers();
    const fakes = stubAudio();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const s = new StruckSound(-12);
    expect(await s.ready()).not.toBeNull();
    const [ac] = fakes.acs;
    vi.advanceTimersByTime(30000);
    expect(ac.suspend).toHaveBeenCalledTimes(1);
    await s.ready();
    s.suspend();
    expect(vi.getTimerCount()).toBe(0);
  });
});
