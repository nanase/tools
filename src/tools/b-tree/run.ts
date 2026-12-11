/**
 * B木のページの模型。操作の列を実行して、1 手ごとのコマを記録する。図と音は記録を再生する。
 * 回数は工程ごとに 0 から数える。ここは追加・検索・範囲・削除・まとめて構築の操作と、全体の実行を受け持つ。
 * 土台は recorder.ts、あふれは overflow.ts、不足は underflow.ts、Bε木は be-tree.ts、二分探索木は bst.ts にある
 */

import { vmOf } from '@lib/algo/tree-keys';
import { beFind, beSend } from './be-tree';
import { bstAdd, bstDel, bstFind } from './bst';
import { type Def, STAGES } from './defs';
import type { StageOps } from './ops';
import { repair, split } from './overflow';
import { Run, ZERO } from './recorder';
import type { RunOpt, Trace } from './trace';
import { rebalance, rotate } from './underflow';

function add(run: Run, k: number): void {
  run.cur = { k, at: -1, q: false };
  run.fr(`${k} を追加`);
  if (run.kind === 'bst') {
    bstAdd(run, k);
    return;
  }
  if (run.kind === 'be') {
    beSend(run, { k });
    return;
  }
  if (run.kind === 'td') {
    tdAdd(run, k);
    return;
  }
  const w = run.walk(k, !run.leafCopy),
    ids = [...w.path, w.id].reverse();
  if (w.found) {
    run.cur = null;
    run.fr(`${k} は登録済み`, { r: [w.id] });
    return;
  }
  run.insertSorted(w.id, k);
  run.cur = null;
  if (run.kind !== 'cow') run.cnt.w++;
  run.fr(`${k} を葉へ`, { w: [w.id], hot: [k] });
  repair(run, w.id);
  if (run.kind === 'cow') run.rewrite(ids);
}

function tdAdd(run: Run, k: number): void {
  const full = (id: number) => run.n(id).k.length >= run.maxK;
  if (full(run.root)) {
    run.fr('根が満杯: 先に分割', { bad: run.root });
    split(run, run.root);
  }
  let id = run.root;
  for (;;) {
    run.rd(id);
    if (run.n(id).leaf) break;
    const { i } = run.scan(id, k, false),
      c = run.n(id).c[i];
    run.markEdge(id, i);
    if (full(c)) {
      run.rd(c);
      run.fr('満杯: 下りる前に分割', { bad: c });
      const P = run.n(split(run, c)),
        ci = P.c.indexOf(c);
      id = k > P.k[ci] ? P.c[ci + 1] : c;
    } else id = c;
  }
  run.insertSorted(id, k);
  run.cur = null;
  run.cnt.w++;
  run.fr(`${k} を葉へ`, { w: [id], hot: [k] });
}

function find(run: Run, k: number): void {
  run.cur = { k, at: -1, q: true };
  run.fr(`${k} を検索`);
  if (run.kind === 'bst') {
    bstFind(run, k);
    return;
  }
  if (run.kind === 'be') {
    beFind(run, k);
    return;
  }
  const w = run.walk(k, !run.leafCopy);
  run.cur = null;
  if (w.found) run.fr(`${k} を発見`, { r: [w.id], got: [k] });
  else run.fr(`${k} なし`, { r: [w.id] });
}

function range(run: Run, lo: number, hi: number): void {
  run.cur = { k: lo, hi, at: -1, q: true };
  run.fr(`${lo}〜${hi} を読み出し`);
  const emit = (k: number, id: number): void => {
    if (run.out.includes(k)) return;
    run.out.push(k);
    run.fr(`${run.out.length} 個目: ${k}`, { r: [id], got: [k] });
  };
  if (run.kind === 'bp') {
    let id = run.root;
    while (!run.n(id).leaf) {
      run.rd(id);
      const { i } = run.scan(id, lo, false);
      run.markEdge(id, i);
      id = run.n(id).c[i];
    }
    run.rd(id);
    for (;;) {
      let more = true;
      for (const v of run.n(id).k) {
        if (v > hi) {
          more = false;
          break;
        }
        if (v >= lo) emit(v, id);
      }
      const nx = run.n(id).next;
      if (!more || nx < 0) break;
      id = nx;
      run.rd(id, '隣の葉へ');
    }
    return;
  }
  const visit = (id: number): void => {
    if (id < 0) return;
    const v = run.n(id);
    run.rd(id);
    for (const b of v.buf) if (!b.del && b.k >= lo && b.k <= hi) emit(b.k, id);
    if (v.leaf && run.kind !== 'bst') {
      for (const x of v.k) if (x >= lo && x <= hi) emit(x, id);
      return;
    }
    v.k.forEach((x, i) => {
      if (lo < x || (run.leafCopy && lo <= x)) visit(v.c[i]);
      if (!run.leafCopy && x >= lo && x <= hi) {
        if (run.cur) run.cur = { ...run.cur, at: id };
        run.fr('親へ', { r: [id] });
        emit(x, id);
      }
    });
    if (hi >= v.k[v.k.length - 1]) visit(v.c[v.k.length]);
  };
  visit(run.root);
}

function del(run: Run, k: number): void {
  if (run.kind === 'bst') {
    bstDel(run, k);
    return;
  }
  run.cur = { k, at: -1, q: true };
  run.fr(`${k} を削除`);
  if (run.kind === 'be') {
    beSend(run, { k, del: true });
    return;
  }
  const w = run.walk(k, !run.leafCopy),
    ids = [...w.path, w.id].reverse();
  run.cur = null;
  if (!w.found) {
    run.fr(`${k} なし`, { r: [w.id] });
    return;
  }
  let leaf = w.id;
  if (!run.n(w.id).leaf) {
    /* 途中のノードのキーは、左の最大と入れ替えてから葉で消す */
    let s = run.n(w.id).c[w.i];
    run.markEdge(w.id, w.i);
    while (!run.n(s).leaf) {
      run.rd(s, '左の最大を探索');
      ids.unshift(s);
      s = run.n(s).c[run.n(s).k.length];
    }
    run.rd(s, '左の最大を探索');
    ids.unshift(s);
    const L = run.mut(s),
      up = L.k[L.k.length - 1];
    run.mut(w.id).k[w.i] = up;
    L.k.pop();
    if (run.kind !== 'cow') run.cnt.w += 2;
    run.fr(`${up} を上へ`, { w: [s, w.id], hot: [up] });
    leaf = s;
  } else {
    run.mut(leaf).k.splice(w.i, 1);
    if (run.kind !== 'cow') run.cnt.w++;
    run.fr(`${k} を削除`, { w: [leaf] });
  }
  rebalance(run, leaf);
  if (run.kind === 'cow') run.rewrite(ids);
}

function bulk(run: Run, keys: readonly number[]): void {
  const levels = [run.root],
    bp = run.leafCopy;
  run.fr('整列して左から詰め込み');
  const put = (k: number, lv: number): void => {
    const id = levels[lv];
    if (run.n(id).k.length < run.maxK) {
      run.mut(id).k.push(k);
      return;
    }
    run.cnt.w++;
    const r = run.node(lv === 0);
    if (lv === 0 && bp) {
      run.mut(r).k = [k];
      run.mut(id).next = r;
    }
    levels[lv] = r;
    if (lv + 1 === levels.length) {
      const t = run.node(false);
      run.mut(t).c = [id];
      levels.push(t);
      run.root = t;
    }
    put(k, lv + 1);
    run.mut(levels[lv + 1]).c.push(r);
  };
  keys.forEach((k, i) => {
    run.nextI = i + 1;
    put(k, 0);
    run.fr(`${k} を詰め込み`, { w: [levels[0]], hot: [k] });
  });
  /* 右端のノードの不足は左隣から借りる。下の段が借りる相手を持てるよう上の段から直す */
  for (let lv = levels.length - 2; lv >= 0; lv--) {
    const id = levels[lv],
      p = levels[lv + 1];
    while (run.n(id).k.length < run.minK) {
      const i = run.n(p).c.indexOf(id);
      rotate(run, run.n(p).c[i - 1], id, p, i - 1, true);
    }
  }
  run.cnt.w += levels.length;
}

/** 全部の操作を実行してコマの列を作る */
export function runTrace(def: Def, m: number, ops: StageOps, opt: RunOpt = {}): Trace {
  const keys = ops[0].flatMap((o) => (o.t === 'add' ? [o.k] : o.t === 'bulk' ? [...o.keys] : [])),
    R = new Run(def, m, opt),
    starts: Trace['starts'] = [0, 0, 0, 0],
    totals: Trace['totals'] = [{ ...ZERO }, { ...ZERO }, { ...ZERO }, { ...ZERO }];
  for (const s of [0, 1, 2, 3] as const) {
    R.step = s;
    R.cnt = { ...ZERO };
    R.out = [];
    R.cur = null;
    R.tok = 0;
    starts[s] = R.F.length;
    R.fr('');
    ops[s].forEach((op, i) => {
      R.tok = i;
      if (op.t === 'add') {
        R.nextI++;
        add(R, op.k);
      } else if (op.t === 'bulk') bulk(R, op.keys);
      else if (op.t === 'find') find(R, op.k);
      else if (op.t === 'range') range(R, op.lo, op.hi);
      else del(R, op.k);
      R.cur = null;
      R.fr('');
    });
    R.tok = ops[s].length;
    R.fr(`${STAGES[s][1]} 完了`);
    totals[s] = { ...R.cnt };
  }
  return {
    def,
    m: R.m,
    maxK: R.maxK,
    minK: R.minK,
    rootK: R.rootK,
    frames: R.F,
    starts,
    totals,
    keys,
    vm: opt.vm ?? vmOf(keys.length),
    bufCap: R.bufCap,
    leafCopy: R.leafCopy,
    maxDepth: R.maxDepth,
  };
}
