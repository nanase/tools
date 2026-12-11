import { afterEach, describe, expect, it } from 'vitest';
import { epochNow, nowDate, nowS, perfNow, setEpochSource, setPerfSource } from '../../src/lib/num/clock';
import { Clock } from '../../src/tools/pendulum-clock/model';

afterEach(() => {
  setPerfSource(null);
  setEpochSource(null);
});

describe('nowS', () => {
  it('perfNow を秒にした値で、差し替えが届く', () => {
    setPerfSource(() => 2500);
    expect(nowS()).toBe(2.5);
  });
});

describe('perfNow', () => {
  it('既定は performance.now', () => {
    const a = performance.now(),
      t = perfNow(),
      b = performance.now();
    expect(t).toBeGreaterThanOrEqual(a);
    expect(t).toBeLessThanOrEqual(b);
  });
  it('差し替えると固定でき、null で戻る', () => {
    setPerfSource(() => 1234);
    expect(perfNow()).toBe(1234);
    setPerfSource(null);
    expect(perfNow()).toBeGreaterThanOrEqual(0);
    expect(perfNow()).toBeLessThan(1e9);
  });
  it('取り込んだ名前のまま呼べば差し替えが届く', () => {
    const f = () => perfNow();
    let t = 10;
    setPerfSource(() => t);
    expect(f()).toBe(10);
    t = 25;
    expect(f()).toBe(25);
  });
});

describe('epochNow・nowDate', () => {
  it('既定は Date.now', () => {
    const a = Date.now(),
      t = epochNow(),
      b = Date.now();
    expect(t).toBeGreaterThanOrEqual(a);
    expect(t).toBeLessThanOrEqual(b);
  });
  it('差し替えた時刻から nowDate も決まる', () => {
    setEpochSource(() => Date.UTC(2026, 5, 21, 3, 0, 0));
    expect(epochNow()).toBe(Date.UTC(2026, 5, 21, 3, 0, 0));
    expect(nowDate().toISOString()).toBe('2026-06-21T03:00:00.000Z');
    setEpochSource(() => Date.UTC(2026, 11, 21, 3, 0, 0));
    expect(nowDate().toISOString()).toBe('2026-12-21T03:00:00.000Z');
  });
  it('null で Date.now へ戻る', () => {
    setEpochSource(() => 0);
    setEpochSource(null);
    expect(epochNow()).toBeGreaterThan(Date.UTC(2026, 0, 1));
  });
});

describe('時刻を固定したときの表示', () => {
  it('振り子時計は、開いた時刻の針の位置で始まる', () => {
    const at = Date.UTC(2026, 5, 21, 3, 15, 0);
    setEpochSource(() => at);
    const a = new Clock('recoil');
    const b = new Clock('recoil');
    expect(a.clock0).toBe(at);
    expect(a.real).toBe(at);
    expect(b.clockMs()).toBe(a.clockMs());
    expect(b.min12()).toBe(a.min12());
  });
});
