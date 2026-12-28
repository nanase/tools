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

/** 鳴らした音の代わり。消し始める時刻と、止まる時刻を記録する */
interface Note {
  from: number;
  damped: number[];
  stop: number;
}
async function open(): Promise<{ s: StruckSound; notes: Note[] }> {
  const fakes = stubAudio();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const s = new StruckSound(-12),
    notes: Note[] = [];
  await s.ready();
  const link = { connect: (n: unknown) => n, disconnect: () => undefined };
  Object.assign(fakes.acs[0], {
    createBufferSource: () => {
      const n: Note = { from: Number.NaN, damped: [], stop: Number.POSITIVE_INFINITY };
      notes.push(n);
      return {
        ...link,
        start: (t: number) => {
          n.from = t;
        },
        stop: (t: number) => {
          n.stop = t;
        },
      };
    },
    createStereoPanner: () => ({ ...link, pan: { value: 0 } }),
    /* play は、音源のすぐ後に音量のノードを作る */
    createGain: () => {
      const n = notes[notes.length - 1];
      return {
        ...link,
        gain: {
          value: 1,
          cancelScheduledValues: () => undefined,
          setTargetAtTime: (_: number, t: number) => n.damped.push(t),
        },
      };
    },
  });
  return { s, notes };
}
const WAVE = {} as AudioBuffer;

describe('音の重なりと、響きを止める操作', () => {
  it('同じ物を叩き直すと前の音を消し、ほかの物の音は残す', async () => {
    const { s, notes } = await open();
    s.play(1, WAVE, 1, 1, 0);
    s.play(2, WAVE, 1, 1, 0);
    s.play(1, WAVE, 2, 1, 0);
    expect(notes.map((n) => n.damped)).toEqual([[2], [], []]);
  });
  it('止める時刻より後に予約した音は残り、先に鳴る音だけを止める', async () => {
    const { s, notes } = await open();
    s.play(1, WAVE, 3, 1, 0);
    s.play(1, WAVE, 0, 1, 0);
    expect(notes.map((n) => n.damped)).toEqual([[], []]);
    s.damp(1, 1, 0.1);
    expect(notes.map((n) => n.damped)).toEqual([[], [1]]);
    s.damp(1, 4, 0.1);
    expect(notes.map((n) => n.damped)).toEqual([[4], [1]]);
  });
  it('予約を取り消した後に叩いた音も、止められる', async () => {
    const { s, notes } = await open();
    s.play(1, WAVE, 3, 1, 0);
    s.cut();
    s.play(1, WAVE, 2, 1, 0);
    s.damp(1, 5, 0.1);
    expect(notes[0].damped).toEqual([0]);
    expect(notes[1].damped).toEqual([5]);
    expect(notes[1].stop).toBeGreaterThan(5);
  });
});
