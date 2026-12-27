import { describe, expect, it } from 'vitest';
import { labelUp, labelWidth, labelX } from '../src/lib/planet/page/label';

describe('惑星の映像に重ねる衛星の名前', () => {
  it('映像の端に近い名前を内側へずらし、離れた名前は動かさない', () => {
    const w = labelWidth('エンケラドス');
    for (const px of [0, 5, 355, 360]) {
      const x = labelX(px, w, 360);
      expect(x - w / 2).toBeGreaterThanOrEqual(8);
      expect(x + w / 2).toBeLessThanOrEqual(352);
    }
    expect(labelX(180, w, 360)).toBe(180);
  });
  it('幅は名前と注記の長いほうに合わせる', () => {
    expect(labelWidth('イオ', '木星の影の中')).toBe(60);
    expect(labelWidth('エンケラドス', '環の裏')).toBe(66);
  });
  it('下の端で切れる名前は丸の上に、上の端で切れる名前は下に出す', () => {
    expect(labelUp(false, 290, 4, false, 300)).toBe(true);
    expect(labelUp(false, 150, 4, true, 300)).toBe(false);
    expect(labelUp(true, 10, 4, false, 300)).toBe(false);
    expect(labelUp(true, 150, 4, true, 300)).toBe(true);
  });
});
