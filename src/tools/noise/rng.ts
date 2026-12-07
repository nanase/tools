/**
 * 疑似乱数（DOM に依存しない）: xorshift128（Marsaglia 2003）の一様分布と、Box–Muller 法の正規分布。
 * 種が同じなら同じ並びになる。本体は lib/num/rng.ts
 */
export { Xorshift128 as Rng } from '@lib/num/rng';
