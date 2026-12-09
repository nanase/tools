import { describe, expect, it } from 'vitest';
import { levelLabel, snrLabel } from '../../src/lib/audio/labels';

describe('聴き比べの表記', () => {
  it('入力レベルは正の値に + を付け、負の値はマイナス記号にする', () => {
    expect(levelLabel(6)).toBe('+6');
    expect(levelLabel(0)).toBe('0');
    expect(levelLabel(-3)).toBe('−3');
  });
  it('SN 比は小数 1 桁で、誤差がなければ ∞', () => {
    expect(snrLabel(24.04)).toBe('24.0');
    expect(snrLabel(-1.26)).toBe('−1.3');
    expect(snrLabel(Infinity)).toBe('∞');
  });
});
