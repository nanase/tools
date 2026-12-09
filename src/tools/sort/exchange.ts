/** ソートのアルゴリズム: 交換ソート（バブル・シェーカー・コム・ノーム・奇偶転置） */

import type { Fn } from './recorder';

export const bubble: Fn = (r) => {
  const n = r.n;
  for (let e = n - 1; e > 0; e--) {
    let s = false;
    for (let i = 0; i < e; i++)
      if (r.cmp(i, i + 1) > 0) {
        r.swap(i, i + 1);
        s = true;
      }
    r.fix(e, n - 1);
    if (!s) break;
  }
};
export const shaker: Fn = (r) => {
  let lo = 0,
    hi = r.n - 1;
  while (lo < hi) {
    let last = lo;
    for (let i = lo; i < hi; i++)
      if (r.cmp(i, i + 1) > 0) {
        r.swap(i, i + 1);
        last = i;
      }
    r.fix(last + 1, hi);
    hi = last;
    last = hi;
    for (let i = hi; i > lo; i--)
      if (r.cmp(i - 1, i) > 0) {
        r.swap(i - 1, i);
        last = i;
      }
    r.fix(lo, last - 1);
    lo = last;
  }
};
export const comb: Fn = (r) => {
  const n = r.n;
  let g = n,
    s = false;
  while (g > 1 || s) {
    g = Math.max(1, Math.floor(g / 1.3));
    r.info(g);
    s = false;
    for (let i = 0; i + g < n; i++)
      if (r.cmp(i, i + g) > 0) {
        r.swap(i, i + g);
        s = true;
      }
  }
};
export const gnome: Fn = (r) => {
  let i = 1;
  while (i < r.n) {
    if (r.cmp(i - 1, i) <= 0) i++;
    else {
      r.swap(i - 1, i);
      if (i > 1) i--;
    }
  }
};
export const oddeven: Fn = (r) => {
  let s = true;
  while (s) {
    s = false;
    for (let p = 0; p < 2; p++)
      for (let i = p; i + 1 < r.n; i += 2)
        if (r.cmp(i, i + 1) > 0) {
          r.swap(i, i + 1);
          s = true;
        }
  }
};
