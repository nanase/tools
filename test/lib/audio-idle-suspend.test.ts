import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IdleSuspend } from '../../src/lib/audio/idle-suspend';

/** suspend の呼ばれた回数だけを数える AudioContext の代わり */
function fake() {
  const suspend = vi.fn();
  return { ac: { suspend } as unknown as AudioContext, suspend };
}

describe('IdleSuspend', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('数え直さなければ 30 s 後に止める', () => {
    const f = fake();
    const s = new IdleSuspend({ ac: () => f.ac, busy: () => false });
    s.keep();
    vi.advanceTimersByTime(29999);
    expect(f.suspend).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(f.suspend).toHaveBeenCalledTimes(1);
  });

  it('keep を呼ぶたびに数え直す', () => {
    const f = fake();
    const s = new IdleSuspend({ ac: () => f.ac, busy: () => false });
    s.keep();
    vi.advanceTimersByTime(20000);
    s.keep();
    vi.advanceTimersByTime(20000);
    expect(f.suspend).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10000);
    expect(f.suspend).toHaveBeenCalledTimes(1);
  });

  it('busy の間は止めず、busy でなくなってから ms 後に止める', () => {
    const f = fake();
    let busy = true;
    const s = new IdleSuspend({ ac: () => f.ac, busy: () => busy, ms: 1000 });
    s.keep();
    vi.advanceTimersByTime(5000);
    expect(f.suspend).not.toHaveBeenCalled();
    busy = false;
    vi.advanceTimersByTime(1000);
    expect(f.suspend).toHaveBeenCalledTimes(1);
  });

  it('stop を呼ぶと、busy の間の数え直しもやめる', () => {
    const f = fake();
    let busy = true;
    const s = new IdleSuspend({ ac: () => f.ac, busy: () => busy, ms: 1000 });
    s.keep();
    vi.advanceTimersByTime(2500);
    s.stop();
    expect(vi.getTimerCount()).toBe(0);
    busy = false;
    vi.advanceTimersByTime(5000);
    expect(f.suspend).not.toHaveBeenCalled();
  });

  it('stop のあとも、keep で数え直せる', () => {
    const f = fake();
    const s = new IdleSuspend({ ac: () => f.ac, busy: () => false, ms: 1000 });
    s.stop();
    s.keep();
    s.stop();
    s.keep();
    vi.advanceTimersByTime(1000);
    expect(f.suspend).toHaveBeenCalledTimes(1);
  });

  it('AudioContext がまだ無ければ何もしない', () => {
    const s = new IdleSuspend({ ac: () => null, busy: () => false, ms: 10 });
    s.keep();
    expect(() => vi.advanceTimersByTime(20)).not.toThrow();
  });
});
