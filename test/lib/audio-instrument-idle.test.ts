/**
 * 楽器の音の出口が、AudioContext を止めたら、鳴らさない間に止めるタイマー（IdleSuspend）も止めるかの試験
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PianoAudio } from '../../src/lib/acoustics/piano/audio';
import { GuitarAudio } from '../../src/tools/guitar/audio';
import { OrganAudio } from '../../src/tools/organ/audio';
import { RecorderAudio } from '../../src/tools/recorder/audio';
import { TrumpetAudio } from '../../src/tools/trumpet/audio';
import { ViolinAudio } from '../../src/tools/violin/audio';
import { stubAudio } from '../helpers/fake-audio';

let fakes: ReturnType<typeof stubAudio>;

beforeEach(() => {
  vi.useFakeTimers();
  fakes = stubAudio();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 名前、作り方、鳴らさなくなってから止めるまでの時間 [ms] */
const cases = [
  ['ピアノ', () => new PianoAudio(), 60000],
  ['ギター', () => new GuitarAudio(), 30000],
  ['オルガン', () => new OrganAudio(), 60000],
  ['トランペット', () => new TrumpetAudio(), 30000],
  ['リコーダー', () => new RecorderAudio(), 30000],
  ['ヴァイオリン', () => new ViolinAudio(), 30000],
] as const;

describe('suspend を呼んだあとは、止めるまでの時間を数えない', () => {
  for (const [name, make] of cases)
    it(name, async () => {
      const a = make();
      expect(await a.ready()).toBe(true);
      expect(vi.getTimerCount()).toBe(1);
      a.suspend();
      expect(vi.getTimerCount()).toBe(0);
      expect(fakes.acs[0].suspend).toHaveBeenCalledTimes(1);
      /* 次に使えるようにしたら、また数える */
      expect(await a.ready()).toBe(true);
      expect(vi.getTimerCount()).toBe(1);
    });
});

describe('suspend のあとに ready を通さず動き直ったら、また数えて止める', () => {
  for (const [name, make, ms] of cases)
    it(name, async () => {
      const a = make();
      await a.ready();
      a.suspend();
      const ac = fakes.acs[0];
      ac.wake();
      vi.advanceTimersByTime(ms);
      expect(ac.suspend).toHaveBeenCalledTimes(2);
    });
});
