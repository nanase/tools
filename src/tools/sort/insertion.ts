/** ソートのアルゴリズム: 挿入ソート（挿入・二分挿入・シェル） */

import type { Fn, Rec } from './recorder';

/** lo〜hi を挿入ソートする */
export function insertRange(r: Rec, lo: number, hi: number): void {
  for (let i = lo + 1; i <= hi; i++) {
    const k = r.get(i);
    let j = i - 1;
    while (j >= lo && r.cmpv(j, k) > 0) {
      r.set(j + 1, r.get(j));
      j--;
    }
    r.set(j + 1, k);
  }
}
export const insertion: Fn = (r) => {
  for (let i = 1; i < r.n; i++) {
    const k = r.get(i);
    r.pval(k);
    let j = i - 1;
    while (j >= 0 && r.cmpv(j, k) > 0) {
      r.set(j + 1, r.get(j));
      j--;
    }
    r.set(j + 1, k);
  }
  r.pval(-1);
};
/** lo〜j−1 が整列済みのとき、a[j] を二分探索で入れる */
export function binaryInsert(r: Rec, lo0: number, j: number): void {
  const k = r.get(j);
  let lo = lo0,
    hi = j;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (r.cmpv(m, k) > 0) hi = m;
    else lo = m + 1;
  }
  for (let q = j; q > lo; q--) r.set(q, r.get(q - 1));
  r.set(lo, k);
}
export const binsert: Fn = (r) => {
  for (let i = 1; i < r.n; i++) {
    r.pval(r.a[i]);
    binaryInsert(r, 0, i);
  }
  r.pval(-1);
};
/** Ciura の増分。要素数は 1024 までなので 701 で足りる */
const CIURA = [701, 301, 132, 57, 23, 10, 4, 1];
export const shell: Fn = (r) => {
  const n = r.n;
  for (const g of CIURA) {
    if (g >= n) continue;
    r.info(g);
    for (let i = g; i < n; i++) {
      const k = r.get(i);
      let j = i;
      while (j >= g && r.cmpv(j - g, k) > 0) {
        r.set(j, r.get(j - g));
        j -= g;
      }
      r.set(j, k);
    }
  }
};
