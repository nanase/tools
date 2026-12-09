/** ソートのアルゴリズム: 遅いソート（ストゥージ・スロー・ボゴ・ボゾ） */

import { lcgNr } from '@lib/num/rng';
import type { Fn, Rec } from './recorder';

export const stooge: Fn = (r) => {
  const go = (lo: number, hi: number): void => {
    if (r.cmp(lo, hi) > 0) r.swap(lo, hi);
    if (hi - lo + 1 > 2) {
      const t = Math.floor((hi - lo + 1) / 3);
      r.range(lo, hi);
      go(lo, hi - t);
      go(lo + t, hi);
      go(lo, hi - t);
    }
  };
  go(0, r.n - 1);
  r.range(-1, -1);
};
export const slow: Fn = (r) => {
  const go = (lo: number, hi: number): void => {
    if (lo >= hi) return;
    const m = (lo + hi) >> 1;
    r.range(lo, hi);
    go(lo, m);
    go(m + 1, hi);
    if (r.cmp(m, hi) > 0) r.swap(m, hi);
    go(lo, hi - 1);
  };
  go(0, r.n - 1);
  r.range(-1, -1);
};
/** 再現できるよう、種を固定した乱数 */
const lcg = (): (() => number) => lcgNr(12345);
const inOrder = (r: Rec): boolean => {
  for (let i = 0; i + 1 < r.n; i++) if (r.cmp(i, i + 1) > 0) return false;
  return true;
};
export const bogo: Fn = (r) => {
  const rnd = lcg();
  while (!inOrder(r))
    for (let i = r.n - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      if (i !== j) r.swap(i, j);
    }
};
export const bozo: Fn = (r) => {
  const rnd = lcg();
  while (!inOrder(r)) {
    /* 異なる 2 つを選ぶ（Gruber らの bozo-sort+） */
    const i = Math.floor(rnd() * r.n),
      j = Math.floor(rnd() * (r.n - 1));
    r.swap(i, j < i ? j : j + 1);
  }
};
