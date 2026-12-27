/** 乱数のシード。一様乱数は @lib/num/rng の xorshift32 を使う */

/** 受信の計算の既定の種。揺らぎ・雑音・雷は、同じ種と同じ時刻から同じ値になる */
export const SEED = 20261221;

/** 種 a と番号 b を混ぜた、0 でない 32 bit の種を返す（同じ番号なら毎回同じ値） */
export function mix(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 13;
  return h >>> 0 || 1;
}
