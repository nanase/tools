/** 二分探索木（参考）の追加・検索・削除 */

import type { Run } from './recorder';

export function bstAdd(run: Run, k: number): void {
  if (run.root < 0) {
    const r = run.node(true),
      R = run.mut(r);
    R.k = [k];
    R.c = [-1, -1];
    run.root = r;
    run.cur = null;
    run.cnt.w++;
    run.fr(`${k} を根へ`, { w: [r], hot: [k] });
    return;
  }
  let id = run.root;
  for (;;) {
    run.rd(id);
    const x = run.n(id).k[0];
    if (k === x) {
      run.cnt.c++;
      run.cur = null;
      run.fr(`${k} は登録済み`, { r: [id], cell: [id, 0] });
      return;
    }
    run.cnt.c++;
    run.fr(`${k} ${k < x ? '<' : '>'} ${x}`, { r: [id], cell: [id, 0] });
    const i = k < x ? 0 : 1,
      c = run.n(id).c[i];
    if (c < 0) {
      const nw = run.node(true),
        M = run.mut(nw);
      M.k = [k];
      M.c = [-1, -1];
      const P = run.mut(id);
      P.c[i] = nw;
      P.leaf = false;
      run.cur = null;
      run.cnt.w += 2;
      run.fr(`${k} をつなぐ`, { w: [id, nw], hot: [k] });
      return;
    }
    run.markEdge(id, i);
    id = c;
  }
}

export function bstFind(run: Run, k: number): number {
  let id = run.root;
  while (id >= 0) {
    run.rd(id);
    const x = run.n(id).k[0];
    run.cnt.c++;
    if (k === x) {
      run.cur = null;
      run.fr(`${k} を発見`, { r: [id], got: [k] });
      return id;
    }
    run.fr(`${k} ${k < x ? '<' : '>'} ${x}`, { r: [id], cell: [id, 0] });
    const i = k < x ? 0 : 1;
    if (run.n(id).c[i] >= 0) run.markEdge(id, i);
    id = run.n(id).c[i];
  }
  run.cur = null;
  run.fr(`${k} なし`);
  return -1;
}

export function bstDel(run: Run, k: number): void {
  run.cur = { k, at: -1, q: true };
  run.fr(`${k} を削除`);
  const id = bstFind(run, k);
  if (id < 0) return;
  let target = id;
  const V = run.n(id);
  if (V.c[0] >= 0 && V.c[1] >= 0) {
    let s = V.c[1];
    while (run.n(s).c[0] >= 0) {
      run.rd(s, '右の最小を探索');
      s = run.n(s).c[0];
    }
    run.rd(s, '右の最小を探索');
    const sv = run.n(s).k[0];
    run.mut(id).k = [sv];
    run.cnt.w++;
    run.fr(`${sv} を上へ`, { w: [id], hot: [sv] });
    target = s;
  }
  const T = run.n(target),
    child = T.c[0] >= 0 ? T.c[0] : T.c[1],
    p = run.parentOf(target);
  if (p < 0) run.root = child;
  else {
    const P = run.mut(p);
    P.c[P.c.indexOf(target)] = child;
    if (P.c[0] < 0 && P.c[1] < 0) P.leaf = true;
    run.cnt.w++;
  }
  run.drop(target);
  run.fr(`${k} を削除`, { w: p >= 0 ? [p] : [] });
}
