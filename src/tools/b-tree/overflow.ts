/** B木のモデルのあふれ: 分割と、B*木の隣へ分ける・2 つを 3 つへ。親へ送りながら直す */

import type { Run } from './recorder';

/** 2 つに分け、中央のキーを親へ。親を返す */
export function split(run: Run, id: number): number {
  const r = run.node(run.n(id).leaf),
    v = run.mut(id),
    R = run.mut(r),
    copy = run.leafCopy && v.leaf,
    mid = Math.floor((v.k.length - (copy ? 0 : 1)) / 2),
    sep = v.k[mid],
    par = run.parentOf(id);
  if (copy) {
    R.k = v.k.slice(mid);
    v.k = v.k.slice(0, mid);
    R.next = v.next;
    v.next = r;
  } else {
    R.k = v.k.slice(mid + 1);
    R.c = v.c.slice(mid + 1);
    v.k = v.k.slice(0, mid);
    v.c = v.c.slice(0, mid + 1);
  }
  if (v.buf.length) {
    R.buf = v.buf.filter((b) => b.k >= sep);
    v.buf = v.buf.filter((b) => b.k < sep);
  }
  let p = par;
  if (p < 0) {
    p = run.node(false);
    const P = run.mut(p);
    P.k = [sep];
    P.c = [id, r];
    run.root = p;
  } else {
    const P = run.mut(p),
      i = P.c.indexOf(id);
    P.k.splice(i, 0, sep);
    P.c.splice(i + 1, 0, r);
  }
  run.cnt.s++;
  run.cnt.w += run.kind === 'cow' ? 1 : 3;
  run.fr(`分割: ${sep} を親へ`, { w: [id, r, p], hot: [sep] });
  return p;
}

/** 2 つのノードのキーを親のキーごと均等に分け直す */
function share(run: Run, Lid: number, Rid: number, p: number, sepI: number): void {
  const L = run.mut(Lid),
    R = run.mut(Rid),
    P = run.mut(p),
    all = [...L.k, P.k[sepI], ...R.k],
    kids = [...L.c, ...R.c],
    h = all.length >> 1;
  L.k = all.slice(0, h);
  P.k[sepI] = all[h];
  R.k = all.slice(h + 1);
  if (kids.length) {
    L.c = kids.slice(0, h + 1);
    R.c = kids.slice(h + 1);
  }
  run.cnt.w += 3;
  run.fr(`隣へ分ける: 親に ${all[h]}`, { w: [Lid, Rid, p], hot: [all[h]] });
}

/** B*木のあふれ: 隣へ分ける。隣も満杯なら 2 つを 3 つへ。親のあふれの確認が要るときは親を返す */
function starOverflow(run: Run, id: number): number {
  const p = run.parentOf(id);
  if (p < 0) return split(run, id);
  const P0 = run.n(p),
    i = P0.c.indexOf(id),
    right = i + 1 < P0.c.length ? P0.c[i + 1] : -1,
    left = i > 0 ? P0.c[i - 1] : -1;
  if (right >= 0) {
    run.rd(right, '右隣を読み込み');
    if (run.n(right).k.length < run.maxK) {
      share(run, id, right, p, i);
      return -1;
    }
  }
  if (left >= 0) {
    run.rd(left, '左隣を読み込み');
    if (run.n(left).k.length < run.maxK) {
      share(run, left, id, p, i - 1);
      return -1;
    }
  }
  const Lid = right >= 0 ? id : left,
    Rid = right >= 0 ? right : id,
    sepI = right >= 0 ? i : i - 1,
    L = run.mut(Lid),
    R = run.mut(Rid),
    P = run.mut(p),
    all = [...L.k, P.k[sepI], ...R.k],
    kids = [...L.c, ...R.c],
    Mid = run.node(L.leaf),
    M = run.mut(Mid),
    a = Math.floor((all.length - 2) / 3),
    b = Math.floor((all.length - 2 - a) / 2),
    s1 = all[a],
    s2 = all[a + 1 + b];
  L.k = all.slice(0, a);
  M.k = all.slice(a + 1, a + 1 + b);
  R.k = all.slice(a + 2 + b);
  if (kids.length) {
    L.c = kids.slice(0, a + 1);
    M.c = kids.slice(a + 1, a + 2 + b);
    R.c = kids.slice(a + 2 + b);
  }
  P.k.splice(sepI, 1, s1, s2);
  P.c.splice(sepI + 1, 0, Mid);
  run.cnt.s++;
  run.cnt.w += 4;
  run.fr(`2 つを 3 つへ: ${s1} と ${s2} を親に`, { w: [Lid, Mid, Rid, p], hot: [s1, s2] });
  return p;
}

/** あふれを親へ送りながら直す */
export function repair(run: Run, start: number): void {
  let id = start;
  while (id >= 0 && run.n(id).k.length > run.capOf(id)) {
    run.fr('あふれ', { bad: id });
    id = run.kind === 'bs' ? starOverflow(run, id) : split(run, id);
  }
}
