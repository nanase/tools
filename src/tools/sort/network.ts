/** ソートのアルゴリズム: ソーティングネットワーク（バイトニック・バッチャー・ペアワイズ） */

import type { Fn } from './recorder';

export const bitonic: Fn = (r) => {
  const cs = (i: number, j: number, up: boolean): void => {
    const c = r.cmp(i, j);
    if (up ? c > 0 : c < 0) r.swap(i, j);
  };
  const mg = (lo: number, n: number, up: boolean): void => {
    if (n < 2) return;
    let m = 1;
    while (m * 2 < n) m *= 2;
    for (let i = lo; i < lo + n - m; i++) cs(i, i + m, up);
    mg(lo, m, up);
    mg(lo + m, n - m, up);
  };
  const go = (lo: number, n: number, up: boolean): void => {
    if (n < 2) return;
    const m = n >> 1;
    r.range(lo, lo + n - 1);
    go(lo, m, !up);
    go(lo + m, n - m, up);
    r.range(lo, lo + n - 1);
    mg(lo, n, up);
  };
  go(0, r.n, true);
  r.range(-1, -1);
};
export const batcher: Fn = (r) => {
  const n = r.n;
  for (let p = 1; p < n; p *= 2) {
    r.info(p);
    for (let k = p; k >= 1; k >>= 1)
      for (let j = k % p; j <= n - 1 - k; j += 2 * k)
        for (let i = 0; i <= Math.min(k - 1, n - j - k - 1); i++)
          if (Math.floor((i + j) / (2 * p)) === Math.floor((i + j + k) / (2 * p)))
            if (r.cmp(i + j, i + j + k) > 0) r.swap(i + j, i + j + k);
  }
};
export const pairwise: Fn = (r) => {
  const n = r.n,
    cs = (i: number, j: number): void => {
      if (r.cmp(i, j) > 0) r.swap(i, j);
    };
  let a = 1;
  for (; a < n; a *= 2) {
    r.info(a);
    let c = 0;
    for (let b = a; b < n; ) {
      cs(b - a, b);
      c = (c + 1) % a;
      b++;
      if (c === 0) b += a;
    }
  }
  a = Math.floor(a / 4);
  for (let e = 1; a > 0; a = Math.floor(a / 2), e = 2 * e + 1) {
    r.info(a);
    for (let d = e; d > 0; d = Math.floor(d / 2)) {
      let c = 0;
      for (let b = (d + 1) * a; b < n; ) {
        cs(b - d * a, b);
        c = (c + 1) % a;
        b++;
        if (c === 0) b += a;
      }
    }
  }
};
