/** ソートのアルゴリズム: 比較しないソート（計数・基数・バケット・フラッシュ・ビーズ） */

import { insertRange } from './insertion';
import type { Fn, Rec } from './recorder';

/** key の順に補助配列へコピーして戻す（計数の 1 パス）。各キーの先頭の位置（lo からの相対）を返す */
function countPass(r: Rec, lo: number, hi: number, key: (v: number) => number, m: number): Int32Array {
  const cnt = new Int32Array(m + 1);
  for (let i = lo; i <= hi; i++) cnt[key(r.get(i)) + 1]++;
  for (let i = 0; i < m; i++) cnt[i + 1] += cnt[i];
  const st = cnt.slice();
  for (let i = lo; i <= hi; i++) {
    const v = r.get(i);
    r.aset(lo + cnt[key(v)]++, v);
  }
  for (let i = lo; i <= hi; i++) r.set(i, r.aget(i));
  r.aclr(lo, hi);
  return st;
}
export const counting: Fn = (r) => {
  r.auxNew(r.n);
  countPass(r, 0, r.n - 1, (v) => r.key(v), r.km + 1);
};
export const radixLsd: Fn = (r) => {
  r.auxNew(r.n);
  for (let s = 0, d = 1; r.km >> s > 0; s += 2, d++) {
    r.info(d);
    countPass(r, 0, r.n - 1, (v) => (r.key(v) >> s) & 3, 4);
  }
};
export const radixMsd: Fn = (r) => {
  r.auxNew(r.n);
  let top = 0;
  while (r.km >> (top + 2) > 0) top += 2;
  const go = (lo: number, hi: number, s: number): void => {
    if (lo >= hi || s < 0) return;
    r.range(lo, hi);
    r.info((top - s) / 2 + 1);
    const st = countPass(r, lo, hi, (v) => (r.key(v) >> s) & 3, 4);
    for (let i = 0; i < 4; i++) go(lo + st[i], lo + st[i + 1] - 1, s - 2);
  };
  go(0, r.n - 1, top);
  r.range(-1, -1);
};
/** 基数 4 の MSD を、補助配列なしで置換して行う */
export const americanFlag: Fn = (r) => {
  let top = 0;
  while (r.km >> (top + 2) > 0) top += 2;
  const go = (lo: number, hi: number, s: number): void => {
    if (lo >= hi || s < 0) return;
    r.range(lo, hi);
    r.info((top - s) / 2 + 1);
    const digit = (v: number): number => (r.key(v) >> s) & 3,
      cnt = [0, 0, 0, 0];
    for (let i = lo; i <= hi; i++) cnt[digit(r.get(i))]++;
    const head = [lo, 0, 0, 0],
      tail = [lo + cnt[0], 0, 0, 0];
    for (let b = 1; b < 4; b++) {
      head[b] = tail[b - 1];
      tail[b] = head[b] + cnt[b];
    }
    const from = head.slice();
    for (let b = 0; b < 4; b++)
      while (head[b] < tail[b]) {
        const d = digit(r.get(head[b]));
        if (d === b) head[b]++;
        else r.swap(head[b], head[d]++);
      }
    for (let b = 0; b < 4; b++) go(from[b], tail[b] - 1, s - 2);
  };
  go(0, r.n - 1, top);
  r.range(-1, -1);
};
export const bucket: Fn = (r) => {
  const n = r.n,
    m = Math.max(2, Math.floor(Math.sqrt(n)));
  r.auxNew(n);
  const st = countPass(r, 0, n - 1, (v) => Math.min(m - 1, Math.floor((r.key(v) * m) / (r.km + 1))), m);
  for (let b = 0; b < m; b++) {
    if (st[b] >= st[b + 1] - 1) continue;
    r.range(st[b], st[b + 1] - 1);
    insertRange(r, st[b], st[b + 1] - 1);
  }
  r.range(-1, -1);
};
/** 値の範囲を約 0.43n の区分に分けて飛ばしてから、挿入ソートで仕上げる（Neubert） */
export const flash: Fn = (r) => {
  const n = r.n;
  let mn = r.get(0),
    mx = mn,
    imx = 0;
  for (let i = 1; i < n; i++) {
    const v = r.get(i);
    if (v < mn) mn = v;
    if (v > mx) {
      mx = v;
      imx = i;
    }
  }
  if (mn === mx) return;
  const m = Math.max(2, Math.floor(0.43 * n)),
    cls = (v: number): number => Math.floor(((m - 1) * (v - mn)) / (mx - mn)),
    L = new Int32Array(m);
  for (let i = 0; i < n; i++) L[cls(r.get(i))]++;
  for (let k = 1; k < m; k++) L[k] += L[k - 1];
  if (imx !== 0) r.swap(imx, 0);
  let moved = 0,
    j = 0,
    k = m - 1;
  while (moved < n - 1) {
    while (j > L[k] - 1) {
      j++;
      k = cls(r.get(j));
    }
    let fl = r.get(j);
    r.pval(fl);
    while (j !== L[k]) {
      k = cls(fl);
      const hold = r.get(L[k] - 1);
      r.set(L[k] - 1, fl);
      fl = hold;
      r.pval(fl);
      L[k]--;
      moved++;
    }
  }
  r.pval(-1);
  insertRange(r, 0, n - 1);
};
/** 高い段から順に、段のビーズを右へ寄せる */
export const bead: Fn = (r) => {
  const n = r.n,
    h = Int32Array.from(r.a);
  for (let lv = r.vm; lv >= 1; lv--) {
    r.info(lv);
    let c = 0;
    for (let i = 0; i < n; i++) {
      r.get(i);
      if (h[i] >= lv) c++;
    }
    for (let i = 0; i < n; i++) {
      const was = h[i] >= lv ? 1 : 0,
        now = i >= n - c ? 1 : 0;
      if (was !== now) r.set(i, r.a[i] + now - was);
    }
  }
};
