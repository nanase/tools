/*
 * 配列の近さを比べる matcher。長さが違うか、どれかの要素の差が tol 以上なら失敗する。
 * test/helpers/setup.ts から読み込まれるので、各テストで import しなくてよい
 */
import { expect } from 'vitest';

declare module 'vitest' {
  interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown> {
    /** すべての要素で |実際 − expected| < tol */
    toBeCloseToArray(expected: ArrayLike<number>, tol: number): R;
  }
}

expect.extend({
  toBeCloseToArray(received: ArrayLike<number>, expected: ArrayLike<number>, tol: number) {
    if (received.length !== expected.length) {
      return { pass: false, message: () => `長さが違う: ${received.length} と ${expected.length}` };
    }
    for (let i = 0; i < received.length; i++) {
      const d = Math.abs(received[i] - expected[i]);
      if (!(d < tol)) {
        return {
          pass: false,
          message: () => `${i} 番目の差が許容を超えた: ${received[i]} と ${expected[i]}（差 ${d}、許容 ${tol}）`,
        };
      }
    }
    return { pass: true, message: () => `すべての要素の差が ${tol} 未満だった` };
  },
});
