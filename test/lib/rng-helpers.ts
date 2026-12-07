/*
 * lib/num/rng.ts にまとめる前の実装を、そのまま写して基準にする。
 * 同じ種で 10^6 個の出力が 1 つ残らず一致すること（ビットまで同じ）を確かめる
 */

export const N = 1_000_000;
export const SEEDS = [0, 1, 7, 99, 12345, 777, 0x2545f491, 0x9e3779b9, 4294967295, -1, 2 ** 32 + 5];

/** n 個ずつ取って、すべて同じか確かめる（配列を作らない） */
export function same(a: () => number, b: () => number, n = N): void {
  for (let i = 0; i < n; i++) {
    const x = a(),
      y = b();
    if (!Object.is(x, y)) throw new Error(`${i} 個目が違う: ${x} と ${y}`);
  }
}
