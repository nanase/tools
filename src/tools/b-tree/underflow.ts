/** B木のモデルの不足: 隣から借りる・併合・B*木の 3 つの分け直し・空の葉の解放。根まで直す */

import type { Run } from './recorder';

function unlinkLeaf(run: Run, id: number): void {
  const leaves: number[] = [],
    walk = (x: number): void => {
      const v = run.n(x);
      if (v.leaf) leaves.push(x);
      else v.c.forEach(walk);
    };
  walk(run.root);
  const i = leaves.indexOf(id);
  if (i > 0) run.mut(leaves[i - 1]).next = run.n(id).next;
}

/** 隣の 1 個を親を通して移す。from が左なら右へ、右なら左へ */
export function rotate(run: Run, from: number, to: number, p: number, sepI: number, fromLeft: boolean): void {
  const F = run.mut(from),
    T = run.mut(to),
    P = run.mut(p);
  if (run.leafCopy && T.leaf) {
    if (fromLeft) {
      const v = F.k.pop() as number;
      T.k.unshift(v);
      P.k[sepI] = v;
    } else {
      T.k.push(F.k.shift() as number);
      P.k[sepI] = F.k[0];
    }
  } else if (fromLeft) {
    T.k.unshift(P.k[sepI]);
    P.k[sepI] = F.k.pop() as number;
    if (F.c.length) T.c.unshift(F.c.pop() as number);
  } else {
    T.k.push(P.k[sepI]);
    P.k[sepI] = F.k.shift() as number;
    if (F.c.length) T.c.push(F.c.shift() as number);
  }
  run.cnt.w += 3;
  run.fr(`${fromLeft ? '左' : '右'}隣から借りる`, { w: [from, to, p], hot: [P.k[sepI]] });
}

/** 2 つを 1 つへ。親のキーを 1 個下ろす */
function merge2(run: Run, a: number, b: number, p: number, si: number): void {
  const A = run.mut(a),
    B = run.n(b),
    P = run.mut(p),
    sep = P.k[si];
  if (run.leafCopy && A.leaf) {
    A.k = [...A.k, ...B.k];
    A.next = B.next;
  } else {
    A.k = [...A.k, sep, ...B.k];
    A.c = [...A.c, ...B.c];
  }
  P.k.splice(si, 1);
  P.c.splice(si + 1, 1);
  run.drop(b);
  run.cnt.m++;
  run.cnt.w += 2;
  run.fr(`併合: ${sep} を下へ`, { w: [a, p], hot: [sep] });
}

/** B*木: 並んだ 3 つを見て、足りれば 3 つで分け直し、足りなければ 2 つへ。親の確認が要るときは true */
function star3(run: Run, p: number, first: number): boolean {
  const P = run.mut(p),
    [a, b, c] = [P.c[first], P.c[first + 1], P.c[first + 2]],
    A = run.mut(a),
    B = run.mut(b),
    C = run.mut(c),
    all = [...A.k, P.k[first], ...B.k, P.k[first + 1], ...C.k],
    kids = [...A.c, ...B.c, ...C.c];
  if (all.length - 2 >= 3 * run.minK) {
    const x = Math.floor((all.length - 2) / 3),
      y = Math.floor((all.length - 2 - x) / 2);
    A.k = all.slice(0, x);
    B.k = all.slice(x + 1, x + 1 + y);
    C.k = all.slice(x + 2 + y);
    P.k[first] = all[x];
    P.k[first + 1] = all[x + 1 + y];
    if (kids.length) {
      A.c = kids.slice(0, x + 1);
      B.c = kids.slice(x + 1, x + 2 + y);
      C.c = kids.slice(x + 2 + y);
    }
    run.cnt.w += 4;
    run.fr('3 つで分け直す', { w: [a, b, c, p], hot: [P.k[first], P.k[first + 1]] });
    return false;
  }
  const x = (all.length - 1) >> 1;
  A.k = all.slice(0, x);
  B.k = all.slice(x + 1);
  if (kids.length) {
    A.c = kids.slice(0, x + 1);
    B.c = kids.slice(x + 1);
  }
  P.k.splice(first, 2, all[x]);
  P.c.splice(first + 2, 1);
  run.drop(c);
  run.cnt.m++;
  run.cnt.w += 3;
  run.fr(`3 つを 2 つへ: ${all[x]} を親に`, { w: [a, b, p], hot: [all[x]] });
  return true;
}

export function rebalance(run: Run, start: number): void {
  let id = start;
  if (run.freeEmpty) {
    while (id !== run.root && run.n(id).k.length === 0 && (run.n(id).leaf || run.n(id).c.length === 0)) {
      const p = run.parentOf(id),
        P = run.mut(p),
        i = P.c.indexOf(id);
      if (run.n(id).leaf) unlinkLeaf(run, id);
      P.c.splice(i, 1);
      P.k.splice(Math.max(0, i - 1), 1);
      run.cnt.w++;
      run.cnt.m++;
      run.drop(id);
      run.fr('空の葉を解放', { w: [p] });
      id = p;
    }
    fixRoot(run);
    return;
  }
  while (id !== run.root && run.n(id).k.length < run.minK) {
    const p = run.parentOf(id),
      kids = run.n(p).c,
      i = kids.indexOf(id),
      lid = i > 0 ? kids[i - 1] : -1,
      rid = i + 1 < kids.length ? kids[i + 1] : -1;
    run.fr('キーの不足', { bad: id });
    if (lid >= 0) run.rd(lid, '左隣を読み込み');
    if (lid >= 0 && run.n(lid).k.length > run.minK) {
      rotate(run, lid, id, p, i - 1, true);
      return;
    }
    if (rid >= 0) run.rd(rid, '右隣を読み込み');
    if (rid >= 0 && run.n(rid).k.length > run.minK) {
      rotate(run, rid, id, p, i, false);
      return;
    }
    if (run.kind === 'bs' && kids.length >= 3) {
      /* 自分を含む並んだ 3 つ。端なら 2 つ隣も読む */
      const first = Math.max(0, Math.min(kids.length - 3, i - 1));
      if (first + 2 !== i + 1 && first !== i - 1) run.rd(kids[first === i ? i + 2 : i - 2], '2 つ隣を読み込み');
      if (!star3(run, p, first)) return;
    } else {
      merge2(run, lid >= 0 ? lid : id, lid >= 0 ? id : rid, p, lid >= 0 ? i - 1 : i);
    }
    id = p;
  }
  fixRoot(run);
}

function fixRoot(run: Run): void {
  const R = run.N[run.root];
  if (R && !R.leaf && R.k.length === 0 && R.c.length === 1) {
    const c = R.c[0],
      old = run.root;
    run.root = c;
    run.drop(old);
    run.fr('根を外す: 1 段減る', { w: [c] });
  }
}
