/** ソートのアルゴリズム: 分割ソート（クイックソートの各種・デュアルピボット・イントロ・pdq） */

import { insertRange } from './insertion';
import type { Fn, Rec } from './recorder';
import { heapRange } from './selection';

/** 末尾の要素をピボットにして分割する（Lomuto）。ピボットの位置を返す */
function lomuto(r: Rec, lo: number, hi: number): number {
  r.pivot(hi);
  let i = lo;
  for (let j = lo; j < hi; j++)
    if (r.cmp(j, hi) < 0) {
      if (i !== j) r.swap(i, j);
      i++;
    }
  if (i !== hi) r.swap(i, hi);
  r.pivot(-1);
  r.fix(i, i);
  return i;
}
export const quickLast: Fn = (r) => {
  const go = (lo: number, hi: number): void => {
    if (lo > hi) return;
    if (lo === hi) {
      r.fix(lo, lo);
      return;
    }
    r.range(lo, hi);
    const p = lomuto(r, lo, hi);
    go(lo, p - 1);
    go(p + 1, hi);
  };
  go(0, r.n - 1);
  r.range(-1, -1);
};
export const quickMid: Fn = (r) => {
  const go = (lo: number, hi: number): void => {
    if (lo >= hi) {
      if (lo === hi) r.fix(lo, lo);
      return;
    }
    r.range(lo, hi);
    const p = r.get((lo + hi) >> 1);
    r.pval(p);
    let i = lo,
      j = hi;
    while (i <= j) {
      while (r.cmpv(i, p) < 0) i++;
      while (r.cmpv(j, p) > 0) j--;
      if (i <= j) {
        if (i !== j) r.swap(i, j);
        i++;
        j--;
      }
    }
    go(lo, j);
    go(i, hi);
  };
  go(0, r.n - 1);
  r.pval(-1);
  r.range(-1, -1);
};
/** 先頭・中央・末尾の中央値を末尾へ運ぶ */
function med3(r: Rec, lo: number, hi: number): void {
  const m = (lo + hi) >> 1;
  if (r.cmp(m, lo) < 0) r.swap(m, lo);
  if (r.cmp(hi, lo) < 0) r.swap(hi, lo);
  if (r.cmp(hi, m) < 0) r.swap(hi, m);
  r.swap(m, hi);
}
export const quickMed: Fn = (r) => {
  const go = (lo: number, hi: number): void => {
    if (lo > hi) return;
    if (lo === hi) {
      r.fix(lo, lo);
      return;
    }
    r.range(lo, hi);
    if (hi - lo >= 2) med3(r, lo, hi);
    const p = lomuto(r, lo, hi);
    go(lo, p - 1);
    go(p + 1, hi);
  };
  go(0, r.n - 1);
  r.range(-1, -1);
};
export const quick3: Fn = (r) => {
  const go = (lo: number, hi: number): void => {
    if (lo >= hi) {
      if (lo === hi) r.fix(lo, lo);
      return;
    }
    r.range(lo, hi);
    const p = r.get((lo + hi) >> 1);
    r.pval(p);
    let lt = lo,
      gt = hi,
      i = lo;
    while (i <= gt) {
      const c = r.cmpv(i, p);
      if (c < 0) {
        if (lt !== i) r.swap(lt, i);
        lt++;
        i++;
      } else if (c > 0) {
        if (i !== gt) r.swap(i, gt);
        gt--;
      } else i++;
    }
    r.fix(lt, gt);
    go(lo, lt - 1);
    go(gt + 1, hi);
  };
  go(0, r.n - 1);
  r.pval(-1);
  r.range(-1, -1);
};
export const dual: Fn = (r) => {
  const go = (lo: number, hi: number): void => {
    if (lo >= hi) {
      if (lo === hi) r.fix(lo, lo);
      return;
    }
    r.range(lo, hi);
    if (r.cmp(lo, hi) > 0) r.swap(lo, hi);
    r.pivot(lo);
    r.pivot2(hi);
    let l = lo + 1,
      g = hi - 1,
      k = l;
    while (k <= g) {
      if (r.cmp(k, lo) < 0) {
        if (k !== l) r.swap(k, l);
        l++;
      } else if (r.cmp(k, hi) >= 0) {
        while (k < g && r.cmp(g, hi) > 0) g--;
        if (k !== g) r.swap(k, g);
        g--;
        if (r.cmp(k, lo) < 0) {
          if (k !== l) r.swap(k, l);
          l++;
        }
      }
      k++;
    }
    l--;
    g++;
    if (l !== lo) r.swap(lo, l);
    if (g !== hi) r.swap(hi, g);
    r.pivot(-1);
    r.pivot2(-1);
    r.fix(l, l);
    r.fix(g, g);
    go(lo, l - 1);
    go(l + 1, g - 1);
    go(g + 1, hi);
  };
  go(0, r.n - 1);
  r.range(-1, -1);
};
export const intro: Fn = (r) => {
  const go = (lo0: number, hi0: number, d0: number): void => {
    let hi = hi0,
      d = d0;
    while (hi - lo0 >= 16) {
      if (d === 0) {
        r.range(lo0, hi);
        heapRange(r, lo0, hi, false);
        return;
      }
      d--;
      r.range(lo0, hi);
      med3(r, lo0, hi);
      const p = lomuto(r, lo0, hi);
      go(p + 1, hi, d);
      hi = p - 1;
    }
  };
  go(0, r.n - 1, 2 * Math.floor(Math.log2(r.n)));
  r.range(-1, -1);
  insertRange(r, 0, r.n - 1);
};
/** 簡略版の pdqsort: 分岐の少ない分割は使わず、順序の検出・等しい要素の分離・ヒープへの切り替えを残す */
export const pdq: Fn = (r) => {
  /** 先頭をピボットにして分割し、ピボットの位置と、交換せずに済んだかを返す */
  const partRight = (lo: number, hi: number): [number, boolean] => {
    const p = r.get(lo);
    r.pval(p);
    let i = lo + 1,
      j = hi;
    while (i <= hi && r.cmpv(i, p) < 0) i++;
    while (j >= i && r.cmpv(j, p) >= 0) j--;
    const already = i > j;
    while (i < j) {
      r.swap(i, j);
      i++;
      j--;
      while (r.cmpv(i, p) < 0) i++;
      while (r.cmpv(j, p) >= 0) j--;
    }
    if (j !== lo) r.swap(lo, j);
    return [j, already];
  };
  /** ピボットと等しい要素を左へ集め、その右端を返す */
  const partLeft = (lo: number, hi: number): number => {
    const p = r.get(lo);
    r.pval(p);
    let i = lo + 1,
      j = hi;
    while (j >= i && r.cmpv(j, p) > 0) j--;
    while (i <= j && r.cmpv(i, p) <= 0) i++;
    while (i < j) {
      r.swap(i, j);
      j--;
      i++;
      while (r.cmpv(j, p) > 0) j--;
      while (i <= j && r.cmpv(i, p) <= 0) i++;
    }
    if (j !== lo) r.swap(lo, j);
    return j;
  };
  /** 挿入を 8 回の移動まで試す。終わったら true */
  const partialInsert = (lo: number, hi: number): boolean => {
    let moved = 0;
    for (let i = lo + 1; i <= hi; i++) {
      if (r.cmp(i, i - 1) >= 0) continue;
      const k = r.get(i);
      let j = i - 1;
      while (j >= lo && r.cmpv(j, k) > 0) {
        r.set(j + 1, r.get(j));
        j--;
        moved++;
      }
      r.set(j + 1, k);
      if (moved > 8) return false;
    }
    return true;
  };
  const go = (lo0: number, hi: number, bad0: number, left0: boolean): void => {
    let lo = lo0,
      bad = bad0,
      leftmost = left0;
    for (;;) {
      const size = hi - lo + 1;
      if (size < 24) {
        r.range(lo, hi);
        insertRange(r, lo, hi);
        return;
      }
      r.range(lo, hi);
      /* 3 値の中央値を先頭へ */
      const m = lo + (size >> 1);
      if (r.cmp(m, lo) < 0) r.swap(m, lo);
      if (r.cmp(hi, lo) < 0) r.swap(hi, lo);
      if (r.cmp(hi, m) < 0) r.swap(hi, m);
      r.swap(lo, m);
      if (!leftmost && r.cmp(lo - 1, lo) >= 0) {
        lo = partLeft(lo, hi) + 1;
        continue;
      }
      const [p, already] = partRight(lo, hi),
        ls = p - lo,
        rs = hi - p;
      r.fix(p, p);
      if (ls < size >> 3 || rs < size >> 3) {
        if (--bad === 0) {
          heapRange(r, lo, hi, false);
          return;
        }
        /* 偏った分割のあとは、要素を入れ替えて形を崩す */
        if (ls >= 24) {
          r.swap(lo, lo + (ls >> 2));
          r.swap(p - 1, p - (ls >> 2));
        }
        if (rs >= 24) {
          r.swap(p + 1, p + 1 + (rs >> 2));
          r.swap(hi, hi - (rs >> 2));
        }
      } else if (already && partialInsert(lo, p - 1) && partialInsert(p + 1, hi)) return;
      go(lo, p - 1, bad, leftmost);
      lo = p + 1;
      leftmost = false;
    }
  };
  go(0, r.n - 1, Math.floor(Math.log2(r.n)), true);
  r.pval(-1);
  r.range(-1, -1);
};
