/**
 * AudioContext の時計が等速になるまでの待ち（src/lib/audio/steady-clock.ts）。
 * 時計は、経った実時間 [ms] から currentTime [s] を返す関数で動かす
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { steadyClock } from '../../src/lib/audio/steady-clock';
import { setPerfSource } from '../../src/lib/num/clock';

/** 終わるまでにかかった時間 [s] と、返った値 */
async function run(clock: (ms: number) => number, max = 1): Promise<{ took: number; got: number | null }> {
  const t0 = performance.now(),
    ac = {
      get currentTime() {
        return clock(performance.now() - t0);
      },
    },
    p = steadyClock(ac, max).then((got) => ({ took: (performance.now() - t0) / 1000, got }));
  await vi.advanceTimersByTimeAsync(max * 1000 + 100);
  return p;
}

beforeEach(() => {
  vi.useFakeTimers();
  setPerfSource(() => performance.now());
});
afterEach(() => {
  setPerfSource(null);
  vi.useRealTimers();
});

describe('音の時計が落ち着くまでの待ち', () => {
  it('等速で進んでいれば、0.1 秒ほどで終える', async () => {
    const { took, got } = await run((ms) => 5 + ms / 1000);
    expect(took).toBeLessThanOrEqual(0.16);
    expect(got).toBeGreaterThanOrEqual(0.1);
  });
  it('currentTime が 10 ms ずつ進む機器でも、すぐ終える', async () => {
    const { took } = await run((ms) => Math.floor(ms / 10) / 100);
    expect(took).toBeLessThanOrEqual(0.2);
  });
  it('遅れを取り戻す間（2 倍の速さ）は待ち、等速に戻ってから終える', async () => {
    const { took, got } = await run((ms) => (ms < 400 ? (2 * ms) / 1000 : 0.4 + ms / 1000));
    expect(took).toBeGreaterThan(0.45);
    expect(took).toBeLessThan(0.7);
    expect(got).not.toBeNull();
  });
  it('動き始めるまでの時間は、返す値に含めない', async () => {
    const { took, got } = await run((ms) => Math.max(0, ms - 300) / 1000);
    expect(took).toBeGreaterThanOrEqual(0.38);
    expect(got).toBeLessThanOrEqual(0.18);
  });
  it('止まったままなら、上限で終えて null を返す', async () => {
    const { took, got } = await run(() => 0);
    expect(got).toBeNull();
    expect(took).toBeGreaterThanOrEqual(1);
    expect(took).toBeLessThan(1.1);
  });
});
