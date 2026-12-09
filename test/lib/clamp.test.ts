import { describe, expect, it } from 'vitest';
import { clamp, clampLoWins } from '../../src/lib/num/clamp';

describe('範囲に収める', () => {
  it.each([
    [5, 0, 10, 5],
    [-1, 0, 10, 0],
    [11, 0, 10, 10],
    [0, 0, 10, 0],
    [10, 0, 10, 10],
  ])('clamp(%d, %d, %d) は %d', (v, lo, hi, want) => {
    expect(clamp(v, lo, hi)).toBe(want);
    expect(clampLoWins(v, lo, hi)).toBe(want);
  });

  it('下限が上限より大きいと、clamp は上限、clampLoWins は下限を返す', () => {
    for (const v of [-5, 3, 7, 20]) {
      expect(clamp(v, 10, 2)).toBe(2);
      expect(clampLoWins(v, 10, 2)).toBe(10);
    }
  });

  it('NaN はそのまま返す', () => {
    expect(clamp(Number.NaN, 0, 1)).toBeNaN();
    expect(clampLoWins(Number.NaN, 0, 1)).toBeNaN();
  });
});
