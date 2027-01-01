import { describe, expect, it } from 'vitest';
import { mix, smooth } from '../../src/lib/num/mix';

describe('2 つの値の間', () => {
  it('mix は割合で分けた値を返し、範囲の外も延ばす', () => {
    expect([0, 0.25, 1, 2].map((t) => mix(10, 20, t))).toEqual([10, 12.5, 20, 30]);
  });
  it('smooth は両端の外で 0 と 1 に止まり、中央で 0.5 になる', () => {
    expect([1, 2, 3, 4, 5].map((x) => smooth(2, 4, x))).toEqual([0, 0, 0.5, 1, 1]);
    /* 両端の近くでは、まっすぐ結んだ値より端に寄る */
    expect(smooth(0, 1, 0.25)).toBeCloseTo(0.15625);
    expect(smooth(4, 2, 3.5)).toBeCloseTo(1 - smooth(2, 4, 3.5));
  });
});
