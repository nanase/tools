/** ソートのアルゴリズム: マージソート（マージ・ボトムアップ・ティム・パワー・インプレース） */

import { binaryInsert } from './insertion';
import type { Fn, Rec } from './recorder';

/** 左の並びを補助配列へコピーし、前から併合する */
function mergeRange(r: Rec, lo: number, mid: number, hi: number): void {
  r.range(lo, hi);
  for (let k = lo; k <= mid; k++) r.aset(k, r.get(k));
  let i = lo,
    j = mid + 1,
    k = lo;
  while (i <= mid && j <= hi) {
    if (r.cmpv(j, r.x[i]) < 0) r.set(k++, r.get(j++));
    else r.set(k++, r.aget(i++));
  }
  while (i <= mid) r.set(k++, r.aget(i++));
  r.aclr(lo, mid);
}
export const merge: Fn = (r) => {
  r.auxNew(r.n);
  const go = (lo: number, hi: number): void => {
    if (lo >= hi) return;
    const m = (lo + hi) >> 1;
    go(lo, m);
    go(m + 1, hi);
    mergeRange(r, lo, m, hi);
  };
  go(0, r.n - 1);
  r.range(-1, -1);
};
export const bmerge: Fn = (r) => {
  const n = r.n;
  r.auxNew(n);
  for (let w = 1; w < n; w *= 2)
    for (let lo = 0; lo + w < n; lo += 2 * w) mergeRange(r, lo, lo + w - 1, Math.min(lo + 2 * w - 1, n - 1));
  r.range(-1, -1);
};
/** 最初の小さなランの長さ（ティムソートの minrun） */
function minRun(n: number): number {
  let m = n,
    c = 0;
  while (m >= 32) {
    c |= m & 1;
    m >>= 1;
  }
  return m + c;
}
/** i から始まるランを見つけ（降順なら反転し）、minrun まで挿入で伸ばす。次のランの先頭を返す */
function nextRun(r: Rec, i: number, minrun: number): number {
  const n = r.n;
  let j = i + 1;
  if (j < n) {
    const up = r.cmp(j - 1, j) <= 0;
    j++;
    if (up) {
      while (j < n && r.cmp(j - 1, j) <= 0) j++;
    } else {
      while (j < n && r.cmp(j - 1, j) > 0) j++;
      for (let a = i, b = j - 1; a < b; a++, b--) r.swap(a, b);
    }
  }
  const e = Math.min(i + minrun, n);
  r.range(i, Math.max(e, j) - 1);
  for (; j < e; j++) binaryInsert(r, i, j);
  return j;
}
export const tim: Fn = (r) => {
  const n = r.n,
    minrun = minRun(n),
    st: [number, number][] = [];
  r.auxNew(n);
  const mergeAt = (k: number): void => {
    const a = st[k],
      b = st[k + 1];
    mergeRange(r, a[0], a[0] + a[1] - 1, b[0] + b[1] - 1);
    a[1] += b[1];
    st.splice(k + 1, 1);
  };
  let i = 0;
  while (i < n) {
    const j = nextRun(r, i, minrun);
    st.push([i, j - i]);
    i = j;
    while (st.length > 1) {
      const t = st.length;
      if (t > 2 && st[t - 3][1] <= st[t - 2][1] + st[t - 1][1]) {
        if (st[t - 3][1] < st[t - 1][1]) mergeAt(t - 3);
        else mergeAt(t - 2);
      } else if (st[t - 2][1] <= st[t - 1][1]) mergeAt(t - 2);
      else break;
    }
  }
  while (st.length > 1) mergeAt(st.length - 2);
  r.range(-1, -1);
};
/** ラン 2 つの境目の深さ（Munro と Wild の node power） */
function nodePower(s1: number, n1: number, n2: number, n: number): number {
  const a = (s1 + n1 / 2) / n,
    b = (s1 + n1 + n2 / 2) / n;
  let l = 0,
    p = 1;
  while (Math.floor(a * p) === Math.floor(b * p)) {
    l++;
    p *= 2;
  }
  return l;
}
export const power: Fn = (r) => {
  const n = r.n,
    minrun = minRun(n),
    /** [先頭, 長さ, 右の境目の深さ] */
    st: [number, number, number][] = [];
  r.auxNew(n);
  let s = 0,
    e = nextRun(r, 0, minrun);
  while (e < n) {
    const e2 = nextRun(r, e, minrun),
      p = nodePower(s, e - s, e2 - e, n);
    while (st.length && st[st.length - 1][2] > p) {
      const [ts, tl] = st.pop() as [number, number, number];
      mergeRange(r, ts, ts + tl - 1, e - 1);
      s = ts;
    }
    st.push([s, e - s, p]);
    s = e;
    e = e2;
  }
  while (st.length) {
    const [ts, tl] = st.pop() as [number, number, number];
    mergeRange(r, ts, ts + tl - 1, n - 1);
  }
  r.range(-1, -1);
};
/** a〜m−1 と m〜b−1 を、補助配列なしで併合する（SymMerge） */
function symMerge(r: Rec, a: number, m: number, b: number): void {
  if (m - a === 1) {
    let i = m,
      j = b;
    while (i < j) {
      const h = (i + j) >> 1;
      if (r.cmp(h, a) < 0) i = h + 1;
      else j = h;
    }
    for (let k = a; k < i - 1; k++) r.swap(k, k + 1);
    return;
  }
  if (b - m === 1) {
    let i = a,
      j = m;
    while (i < j) {
      const h = (i + j) >> 1;
      if (r.cmp(m, h) >= 0) i = h + 1;
      else j = h;
    }
    for (let k = m; k > i; k--) r.swap(k, k - 1);
    return;
  }
  const mid = (a + b) >> 1,
    n = mid + m;
  let start: number, hi: number;
  if (m > mid) {
    start = n - b;
    hi = mid;
  } else {
    start = a;
    hi = m;
  }
  const p = n - 1;
  while (start < hi) {
    const c = (start + hi) >> 1;
    if (r.cmp(p - c, c) >= 0) start = c + 1;
    else hi = c;
  }
  const end = n - start;
  if (start < m && m < end) rotate(r, start, m, end);
  if (a < start && start < mid) symMerge(r, a, start, mid);
  if (mid < end && end < b) symMerge(r, mid, end, b);
}
/** a〜m−1 と m〜b−1 を入れ替える（3 回の反転） */
function rotate(r: Rec, a: number, m: number, b: number): void {
  const rev = (lo0: number, hi0: number): void => {
    for (let lo = lo0, hi = hi0; lo < hi; lo++, hi--) r.swap(lo, hi);
  };
  rev(a, m - 1);
  rev(m, b - 1);
  rev(a, b - 1);
}
export const inplaceMerge: Fn = (r) => {
  const n = r.n;
  for (let w = 1; w < n; w *= 2)
    for (let lo = 0; lo + w < n; lo += 2 * w) {
      const hi = Math.min(lo + 2 * w, n);
      r.range(lo, hi - 1);
      symMerge(r, lo, lo + w, hi);
    }
  r.range(-1, -1);
};
