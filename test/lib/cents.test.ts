/**
 * lib/music/cents.ts のセントの表示が、まとめる前のピアノ・ギターの実装と同じ値を返すことを固定する。
 * 参照の実装は、各ページにあったコピーをそのまま残したもの
 */

import { describe, expect, it } from 'vitest';
import { cents, signedCents } from '../../src/lib/music/cents';

/** まとめる前のコピー */
const signed = (v: number, d = 1) => (v >= 0.05 ? '+' : v <= -0.05 ? '−' : '±') + Math.abs(v).toFixed(d);

describe('セントとその表示', () => {
  it('cents は 1200·log2(f/ref)', () => {
    expect(cents(880, 440)).toBe(1200);
    expect(cents(440, 440)).toBe(0);
    for (const f of [27.5, 261.63, 439, 441, 4186]) expect(cents(f, 440)).toBe(1200 * Math.log2(f / 440));
  });

  it('signedCents は写しと同じ（±0.05 未満は ±、負は −）', () => {
    for (const v of [0, 0.0499, 0.05, -0.0499, -0.05, 1.25, -1.25, 12.345, -7.25, Number.NaN])
      for (const d of [1, 2]) expect(signedCents(v, d)).toBe(signed(v, d));
    expect(signedCents(0.04)).toBe('±0.0');
    expect(signedCents(-3.21)).toBe('−3.2');
    expect(signedCents(3.21, 2)).toBe('+3.21');
  });
});
