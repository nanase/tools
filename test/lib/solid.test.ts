/** 立体の部品の形と行列（lib/gfx/solid.ts） */
import { describe, expect, it } from 'vitest';
import { dirOf, ident, look, move, mul, type P3, persp, Solid } from '../../src/lib/gfx/solid';

/** 頂点ごとの位置と法線 */
const points = ({ d }: Solid): { p: P3; n: P3 }[] =>
  Array.from({ length: d.length / 6 }, (_, i) => ({
    p: [d[i * 6], d[i * 6 + 1], d[i * 6 + 2]],
    n: [d[i * 6 + 3], d[i * 6 + 4], d[i * 6 + 5]],
  }));
const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe('形', () => {
  it('直方体の 12 枚の三角形は、どれも法線が外を向く', () => {
    const v = points(new Solid().box(-1, 1, -2, 2, -3, 3));
    expect(v).toHaveLength(36);
    for (const { p, n } of v) {
      expect(Math.hypot(...n)).toBeCloseTo(1, 9);
      expect(dot(p, n)).toBeGreaterThan(0);
    }
  });
  it('回した形は、頂点が半径の上に並び、法線は軸から外を向く', () => {
    const up = (u: number, v: number, w: number): P3 => [u + 5, w, -v],
      v = points(
        new Solid().lathe(
          [
            [0, 2],
            [10, 2],
          ],
          12,
          up,
          dirOf(up),
        ),
      );
    expect(v).toHaveLength(72);
    for (const { p, n } of v) {
      expect(Math.hypot(p[0] - 5, p[2])).toBeCloseTo(2, 9);
      expect(dot([p[0] - 5, 0, p[2]], n)).toBeCloseTo(2, 9);
    }
  });
});

describe('行列', () => {
  it('単位行列を掛けても変わらず、ずらす行列は足し算になる', () => {
    const a = move(1, 2, 3);
    expect([...mul(a, ident())]).toEqual([...a]);
    expect([...mul(a, move(10, 20, 30))].slice(12)).toEqual([11, 22, 33, 1]);
  });
  it('見ている点は画面の中央に写る', () => {
    const m = mul(persp(2, 1.5, 1, 1000), look([30, 40, 50], [1, 2, 3])),
      q = [0, 1, 3].map((i) => m[i] * 1 + m[4 + i] * 2 + m[8 + i] * 3 + m[12 + i]);
    expect(q[0] / q[2]).toBeCloseTo(0, 5);
    expect(q[1] / q[2]).toBeCloseTo(0, 5);
  });
});
