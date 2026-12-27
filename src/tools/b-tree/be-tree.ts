/** Bε木の追加・削除・検索: 根のバッファへ入れ、あふれたらまとめて下へ送る */

import { repair, split } from './overflow';
import type { Run } from './recorder';
import type { Msg, Node } from './trace';

/** 根のバッファはメモリの上にあるものとし、入れるだけなら読み書きに数えない */
export function beSend(run: Run, msg: Msg): void {
  if (run.n(run.root).leaf) {
    run.rd(run.root);
    const L = run.mut(run.root);
    if (msg.del) L.k = L.k.filter((v) => v !== msg.k);
    else if (!L.k.includes(msg.k)) run.insertSorted(run.root, msg.k);
    run.cur = null;
    run.cnt.w++;
    run.fr(`${msg.k} を${msg.del ? '削除' : '葉へ'}`, { w: [run.root], hot: msg.del ? [] : [msg.k] });
    repair(run, run.root);
    return;
  }
  if (run.cur) run.cur = { ...run.cur, at: run.root };
  run.fr('', { r: [run.root] });
  const R = run.mut(run.root);
  R.buf = R.buf.filter((b) => b.k !== msg.k);
  R.buf.push(msg);
  R.buf.sort((a, b) => a.k - b.k);
  run.cur = null;
  run.fr(`${msg.k} を根のバッファへ`, { w: [run.root], hot: [msg.k] });
  beFlush(run, run.root);
}

function route(v: Node, k: number): number {
  let i = 0;
  while (i < v.k.length && k >= v.k[i]) i++;
  return i;
}

function overfull(run: Run): number {
  const st = [run.root];
  while (st.length) {
    const id = st.pop() as number,
      v = run.n(id);
    if (v.k.length > run.maxK) return id;
    st.push(...v.c);
  }
  return -1;
}

function beFlush(run: Run, id: number): void {
  while (run.N[id] && run.n(id).buf.length > run.bufCap) {
    const v = run.n(id),
      groups = new Map<number, number>();
    for (const b of v.buf) {
      const i = route(v, b.k);
      groups.set(i, (groups.get(i) ?? 0) + 1);
    }
    let best = 0,
      bc = -1;
    for (const [i, c] of groups)
      if (c > bc) {
        best = i;
        bc = c;
      }
    const c = v.c[best],
      moved = v.buf.filter((b) => route(v, b.k) === best);
    run.rd(c, `${moved.length} 個まとめて下へ`);
    const V2 = run.mut(id);
    V2.buf = V2.buf.filter((b) => route(V2, b.k) !== best);
    const C = run.mut(c);
    run.cnt.w += 2;
    if (C.leaf) {
      for (const b of moved) {
        if (b.del) C.k = C.k.filter((x) => x !== b.k);
        else if (!C.k.includes(b.k)) C.k.push(b.k);
      }
      C.k.sort((a, b) => a - b);
      run.fr(`${moved.length} 個を葉へ`, { w: [id, c], hot: moved.map((b) => b.k) });
    } else {
      const keys = new Set(moved.map((b) => b.k));
      C.buf = C.buf.filter((b) => !keys.has(b.k));
      C.buf.push(...moved);
      C.buf.sort((a, b) => a.k - b.k);
      run.fr(`${moved.length} 個を下のバッファへ`, { w: [id, c], hot: moved.map((b) => b.k) });
      beFlush(run, c);
    }
    for (let x = overfull(run); x >= 0; x = overfull(run)) {
      run.fr('あふれ', { bad: x });
      split(run, x);
    }
  }
}

export function beFind(run: Run, k: number): void {
  let id = run.root;
  for (;;) {
    run.rd(id);
    const v = run.n(id),
      b = v.buf.find((m) => m.k === k);
    if (v.buf.length) run.cnt.c += Math.ceil(Math.log2(v.buf.length + 1));
    if (b) {
      run.cur = null;
      run.fr(b.del ? `バッファに削除マーク: ${k} なし` : `バッファで ${k} を発見`, { r: [id], got: b.del ? [] : [k] });
      return;
    }
    const { i } = run.scan(id, k, false);
    if (v.leaf) {
      const f = v.k.includes(k);
      run.cur = null;
      run.fr(f ? `${k} を発見` : `${k} なし`, { r: [id], got: f ? [k] : [] });
      return;
    }
    run.markEdge(id, i);
    id = v.c[i];
  }
}
