import { describe, expect, it } from 'vitest';
import { ease } from '../../src/lib/gfx/story-canvas';

describe('しくみの図の進み', () => {
  it('ease は 0〜1 を滑らかにつなぎ、範囲の外は両端へ丸める', () => {
    expect(ease(-1)).toBe(0);
    expect(ease(0)).toBe(0);
    expect(ease(0.5)).toBe(0.5);
    expect(ease(1)).toBe(1);
    expect(ease(2)).toBe(1);
    expect(ease(0.25)).toBeLessThan(0.25);
  });
});
