/** ソートのアルゴリズム: 選択ソートとヒープ系（選択・双方向選択・ヒープ・スムース・サイクル・パンケーキ） */

import type { Fn, Rec } from './recorder';

export const selection: Fn = (r) => {
  const n = r.n;
  for (let i = 0; i < n - 1; i++) {
    let m = i;
    r.pivot(m);
    for (let j = i + 1; j < n; j++)
      if (r.cmp(j, m) < 0) {
        m = j;
        r.pivot(m);
      }
    if (m !== i) r.swap(i, m);
    r.fix(i, i);
  }
  r.pivot(-1);
};
export const dselection: Fn = (r) => {
  let lo = 0,
    hi = r.n - 1;
  while (lo < hi) {
    let mn = lo,
      mx = lo;
    r.pivot(mn);
    r.pivot2(mx);
    for (let j = lo + 1; j <= hi; j++) {
      if (r.cmp(j, mn) < 0) {
        mn = j;
        r.pivot(mn);
      }
      if (r.cmp(j, mx) > 0) {
        mx = j;
        r.pivot2(mx);
      }
    }
    if (mn !== lo) r.swap(lo, mn);
    if (mx === lo) mx = mn;
    if (mx !== hi) r.swap(hi, mx);
    r.fix(lo, lo);
    r.fix(hi, hi);
    lo++;
    hi--;
  }
  r.pivot(-1);
  r.pivot2(-1);
};
function sift(r: Rec, lo: number, s: number, e: number): void {
  let i = s;
  for (;;) {
    let c = 2 * i + 1;
    if (c >= e) return;
    if (c + 1 < e && r.cmp(lo + c, lo + c + 1) < 0) c++;
    if (r.cmp(lo + i, lo + c) >= 0) return;
    r.swap(lo + i, lo + c);
    i = c;
  }
}
export function heapRange(r: Rec, lo: number, hi: number, mark: boolean): void {
  const m = hi - lo + 1;
  for (let s = (m >> 1) - 1; s >= 0; s--) sift(r, lo, s, m);
  for (let e = m - 1; e > 0; e--) {
    r.swap(lo, lo + e);
    if (mark) {
      r.fix(lo + e, lo + e);
      r.range(lo, lo + e - 1);
    }
    sift(r, lo, 0, e);
  }
}
export const heap: Fn = (r) => {
  r.range(0, r.n - 1);
  heapRange(r, 0, r.n - 1, true);
  r.range(-1, -1);
};
/** Leonardo 数の大きさの木を並べたヒープ。根は右端にある */
export const smooth: Fn = (r) => {
  const n = r.n,
    L = [1, 1];
  while (L[L.length - 1] < n) L.push(L[L.length - 1] + L[L.length - 2] + 1);
  /** 並んでいる木の次数（左から） */
  const ord: number[] = [];
  const sink = (root: number, order: number): void => {
    let i = root,
      o = order;
    while (o >= 2) {
      const right = i - 1,
        left = i - 1 - L[o - 2],
        toLeft = r.cmp(left, right) >= 0,
        c = toLeft ? left : right;
      if (r.cmp(i, c) >= 0) return;
      r.swap(i, c);
      i = c;
      o = toLeft ? o - 1 : o - 2;
    }
  };
  /** k 番目の木の根を、左の木の根と比べて正しい木まで運び、沈める */
  const settle = (k0: number, root: number): void => {
    let k = k0,
      cur = root;
    while (k > 0) {
      const prev = cur - L[ord[k]];
      if (r.cmp(prev, cur) <= 0) break;
      const o = ord[k];
      if (o >= 2) {
        const right = cur - 1,
          left = cur - 1 - L[o - 2];
        if (r.cmp(prev, left) <= 0 || r.cmp(prev, right) <= 0) break;
      }
      r.swap(prev, cur);
      cur = prev;
      k--;
    }
    sink(cur, ord[k]);
  };
  for (let i = 0; i < n; i++) {
    const m = ord.length;
    if (m >= 2 && ord[m - 2] === ord[m - 1] + 1) {
      ord.pop();
      ord[ord.length - 1]++;
    } else if (m >= 1 && ord[m - 1] === 1) ord.push(0);
    else ord.push(1);
    settle(ord.length - 1, i);
  }
  for (let e = n - 1; e > 0; e--) {
    const o = ord.pop() as number;
    r.fix(e, e);
    if (o >= 2) {
      const right = e - 1,
        left = e - 1 - L[o - 2];
      ord.push(o - 1);
      settle(ord.length - 1, left);
      ord.push(o - 2);
      settle(ord.length - 1, right);
    }
  }
};
export const cycle: Fn = (r) => {
  const n = r.n;
  for (let cs = 0; cs < n - 1; cs++) {
    let item = r.get(cs),
      pos = cs;
    r.pval(item);
    for (let i = cs + 1; i < n; i++) if (r.cmpv(i, item) < 0) pos++;
    if (pos === cs) {
      r.fix(cs, cs);
      continue;
    }
    while (r.cmpv(pos, item) === 0) pos++;
    let t = r.get(pos);
    r.set(pos, item);
    item = t;
    r.pval(item);
    while (pos !== cs) {
      pos = cs;
      for (let i = cs + 1; i < n; i++) if (r.cmpv(i, item) < 0) pos++;
      while (r.cmpv(pos, item) === 0) pos++;
      t = r.get(pos);
      r.set(pos, item);
      item = t;
      r.pval(item);
    }
    r.fix(cs, cs);
  }
  r.pval(-1);
};
export const pancake: Fn = (r) => {
  const flip = (k: number): void => {
    for (let i = 0, j = k; i < j; i++, j--) r.swap(i, j);
  };
  for (let e = r.n - 1; e > 0; e--) {
    let m = 0;
    r.pivot(0);
    for (let i = 1; i <= e; i++)
      if (r.cmp(i, m) > 0) {
        m = i;
        r.pivot(m);
      }
    if (m !== e) {
      if (m > 0) flip(m);
      flip(e);
    }
    r.fix(e, e);
  }
  r.pivot(-1);
};
