import { describe, expect, it } from 'vitest';
import { DAMPER_WAIT } from '../src/lib/acoustics/piano/strings';
import { Strikes } from '../src/tools/piano/strikes';

const at = (s: Strikes, t: number) => [...s.waiting(t)].sort((a, b) => a - b);

describe('打った鍵の記録', () => {
  it('打ってから DAMPER_WAIT の間だけ、ダンパーが下りていない鍵に数える', () => {
    const s = new Strikes();
    s.add(60, 1, 1);
    expect(at(s, 0.99)).toEqual([]);
    expect(at(s, 1)).toEqual([60]);
    expect(at(s, 1 + DAMPER_WAIT * 0.9)).toEqual([60]);
    expect(at(s, 1 + DAMPER_WAIT * 1.1)).toEqual([]);
  });
  it('同じ鍵の先の打鍵を予約しても、今の打鍵を忘れない', () => {
    const s = new Strikes();
    s.add(60, 1, 1);
    s.add(60, 1.4, 1.01);
    expect(at(s, 1.05)).toEqual([60]);
    expect(at(s, 1.2)).toEqual([]);
    expect(at(s, 1.45)).toEqual([60]);
  });
  it('取り消した予約は数えず、済んだ打鍵は残す', () => {
    const s = new Strikes();
    s.add(60, 1, 1);
    s.add(64, 1.3, 1);
    s.cancel(1.02);
    expect(at(s, 1.03)).toEqual([60]);
    expect(at(s, 1.32)).toEqual([]);
  });
  it('すべての音を止めたら、何も残らない', () => {
    const s = new Strikes();
    s.add(60, 1, 1);
    s.clear();
    expect(at(s, 1.01)).toEqual([]);
  });
});
