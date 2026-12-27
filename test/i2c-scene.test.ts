import { describe, expect, it } from 'vitest';
import { resistorCode } from '../src/tools/i2c/parts';
import { layout } from '../src/tools/i2c/scene';

describe('I2C のバスの図の並べ方', () => {
  /* 図の幅は、幅 360 px のスマートフォンで 288 px、広い画面で 712 px */
  const cases = [4, 5].flatMap((n) => Array.from({ length: 68 }, (_, i) => [280 + i * 10, n] as const));
  it('どの幅でも図の中に収まり、中の基板は同じ幅になる', () => {
    for (const [w, n] of cases) {
      const { boards } = layout(w, n),
        z = boards[n - 1];
      expect(boards[0].x).toBeGreaterThan(0);
      expect(z.x + z.w).toBeLessThan(w);
      expect(boards[2].w).toBeCloseTo(boards[1].w);
    }
  });
  it('プルアップ抵抗は、IC へ下りる配線に重ならない', () => {
    for (const [w, n] of cases) {
      const { tr, boards } = layout(w, n);
      expect(boards[0].at.gnd - tr).toBeGreaterThan(4);
    }
  });
  it('線の名前は、線の終わりに重ならない', () => {
    for (const [w, n] of cases) {
      const { large, margin, boards } = layout(w, n),
        { w: bw, at } = boards[n - 1];
      expect(bw - margin - 1.8 * large - at.vdd).toBeGreaterThan(4);
    }
  });
});

describe('抵抗に刷る値', () => {
  it('有効数字 2 桁で表せる値は 3 桁で刷る', () => {
    expect([470, 1e3, 4.7e3, 47e3, 10e3].map(resistorCode)).toEqual(['471', '102', '472', '473', '103']);
  });
  it('表せない値は 4 桁で刷り、丸めて桁が上がっても崩れない', () => {
    expect([4.75e3, 9.95e3, 995, 99.7e3].map(resistorCode)).toEqual(['4751', '9951', '9950', '9972']);
    expect(resistorCode(9999)).toBe('103');
  });
});
