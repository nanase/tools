import { describe, expect, it } from 'vitest';
import type { Box } from '../src/tools/siphon/fig';
import { type GapIn, gapSpot, spotBox } from '../src/tools/siphon/gap';

/** 幅 300・高さ 330 の図の右に、縦 100 px の落差の線がある */
const base: GapIn = { x: 280, top: 120, bottom: 220, one: 86, two: 50, W: 300, H: 330, avoid: [] };
const hit = (a: Box, b: Box): boolean => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const at = (avoid: Box[], key: object = {}, q: Partial<GapIn> = {}) => {
  const g = { ...base, ...q, avoid },
    p = gapSpot(key, g);
  return { p, box: spotBox(p, g) };
};

describe('狭い画面の「落差」の位置', () => {
  it('空いていれば、線の左の中央に 1 行で書く', () => {
    const { p } = at([]);
    expect(p).toEqual({ two: false, x: 274, y: 170 });
  });

  it('管や文字に重ならない所を選ぶ', () => {
    const cases: Record<string, Box[]> = {
      左に管が近い: [[180, 100, 215, 240]],
      線の左がふさがっている: [[150, 110, 279, 240]],
      上と左がふさがっている: [[150, 60, 300, 215]],
      '左と下がふさがり、上に負圧の札がある': [
        [150, 116, 279, 330],
        [120, 96, 250, 114],
      ],
    };
    for (const [name, avoid] of Object.entries(cases)) {
      const { box } = at(avoid);
      expect(
        avoid.filter((b) => hit(box, b)),
        name,
      ).toEqual([]);
      expect(box[0], name).toBeGreaterThanOrEqual(2);
      expect(box[3], name).toBeLessThanOrEqual(328);
    }
  });

  it('重ならない限り、同じ例では前の置き方を続ける', () => {
    const key = {},
      pipe: Box = [180, 100, 215, 240];
    expect(at([pipe], key).p.two).toBe(true);
    /* 管が離れても 2 行のまま。別の例なら 1 行に戻る */
    expect(at([], key).p.two).toBe(true);
    expect(at([], {}).p.two).toBe(false);
  });

  it('落差が小さく線の間に入らなくても、位置を返す', () => {
    const { box } = at([[150, 160, 279, 180]], {}, { top: 168, bottom: 171 });
    expect(box.every(Number.isFinite)).toBe(true);
    expect(hit(box, [150, 160, 279, 180])).toBe(false);
  });
});
