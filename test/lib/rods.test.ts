/** 分子の立体図の行列とカメラ（lib/gfx/rods.ts） */
import { describe, expect, it } from 'vitest';
import { cross, dot, look, type M4, mul, orbit, persp, sub, unit, type V3 } from '../../src/lib/gfx/rods';

/** 立体の点を、左右と上下が −1〜1 の図の位置にする */
const at = (m: M4, p: V3): [number, number] => {
  const f = (i: number): number => m[i] * p[0] + m[i + 4] * p[1] + m[i + 8] * p[2] + m[i + 12];
  return [f(0) / f(3), f(1) / f(3)];
};

describe('カメラ', () => {
  it('見ている点は図の中心に写り、中心のずれを渡すと左下へ動く', () => {
    const v = look([3, 2, 6], [1, 0, -1], [0, 1, 0]);
    const [x, y] = at(mul(persp(0.6, 1.5, 0.05, 80), v), [1, 0, -1]);
    expect(x).toBeCloseTo(0, 5);
    expect(y).toBeCloseTo(0, 5);
    const moved = at(mul(persp(0.6, 1.5, 0.05, 80, 0.2, 0.1), v), [1, 0, -1]);
    expect(moved[0]).toBeCloseTo(-0.2, 5);
    expect(moved[1]).toBeCloseTo(-0.1, 5);
  });
  it('縦の画角の端は、図の上の端に写る', () => {
    const m = mul(persp(0.6, 2, 0.05, 80), look([0, 0, 5], [0, 0, 0], [0, 1, 0]));
    const top = 5 * Math.tan(0.3);
    expect(at(m, [0, top, 0])[1]).toBeCloseTo(1, 5);
    expect(at(m, [2 * top, 0, 0])[0]).toBeCloseTo(1, 5);
  });
  it.each([true, false])('見る向きを変えても、距離は変わらず、上の向きは視線と直交する（縦長の図: %s）', (tall) => {
    const c: V3 = [0.5, -1, 2];
    for (const az of [-1.2, 0, 0.7])
      for (const el of [0.1, 0.6]) {
        const { eye, up } = orbit(c, az, el, 9, tall);
        const d = sub(c, eye);
        expect(Math.hypot(...d)).toBeCloseTo(9, 9);
        expect(Math.hypot(...up)).toBeCloseTo(1, 9);
        expect(dot(unit(d), up)).toBeCloseTo(0, 9);
        /* 縦長の図では z の大きい側、横長の図では y の大きい側が上に来る */
        expect(up[tall ? 2 : 1]).toBeGreaterThan(0);
      }
  });
  it('外積は右手系で、長さ 0 のベクトルの向きは 0 のまま返す', () => {
    expect(cross([1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1]);
    expect(unit([0, 0, 0])).toEqual([0, 0, 0]);
  });
});
