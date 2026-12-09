/** 構文解析の手法: 操車場・シフト還元・再帰下降・演算子順位・PEG（パックラット） */

import type { Op } from './defs';
import type { Tok } from './lex';
import type { Rec, StackItem } from './rec';
import type { Rule } from './rule';

const opOf = (t: Tok): Op => t.op as Op;

/** 操車場: 値は木の列、演算子はスタック */
export function parseSY(R: Rec): void {
  const T = R.toks,
    Q = R.rule;
  let want = true;
  const reduce = () => {
    const a = R.stk.pop() as StackItem,
      tok = a.tok as number;
    if (a.k === 'neg') {
      const n = R.neg(tok, R.roots[R.roots.length - 1]);
      R.snap('− を木に', [], [tok], { mk: n });
    } else {
      const r = R.roots[R.roots.length - 1],
        l = R.roots[R.roots.length - 2],
        n = R.bin(tok, l, r);
      R.snap(`${a.t} を木に`, [], [tok], { mk: n });
    }
  };
  for (let i = 0; i < T.length; i++) {
    const t = T[i];
    R.pos = i;
    if (want) {
      if (t.t === 'num') {
        R.pos = i + 1;
        R.leaf(i);
        R.snap(`${t.txt} を読み取り`, [], [i]);
        want = false;
      } else if (t.t === 'neg' || t.t === '(') {
        R.pos = i + 1;
        R.stk.push({ t: t.txt, k: t.t === 'neg' ? 'neg' : 'par', tok: i });
        R.snap(`${t.txt} をスタックへ`, [], [i]);
      } else R.fail(`${t.txt} の前に数なし`, i);
    } else if (t.t === 'op') {
      if (!R.usable(i)) R.fail('省略した × は使用不可', i);
      R.pos = i + 1;
      for (;;) {
        const top = R.stk[R.stk.length - 1];
        if (!top || top.k === 'par') {
          R.stk.push({ t: t.txt, k: 'op', tok: i });
          R.snap(`${t.txt} をスタックへ`, [], [i]);
          break;
        }
        R.cmp++;
        const tk = top.tok as number,
          pa = Q.prec[opOf(T[tk])],
          pb = Q.prec[opOf(t)];
        if (pa > pb || (pa === pb && !Q.right[opOf(t)])) {
          R.snap(
            pa > pb ? `${top.t} は ${t.txt} より先 → ${top.t} を木に` : `同じ順位の左結合 → 先の ${top.t} を木に`,
            [tk, i],
          );
          reduce();
        } else {
          R.snap(pa < pb ? `${t.txt} は ${top.t} より先 → スタックへ` : '同じ順位の右結合 → スタックへ', [tk, i]);
          R.stk.push({ t: t.txt, k: 'op', tok: i });
          R.snap(`${t.txt} をスタックへ`, [], [i]);
          break;
        }
      }
      want = true;
    } else if (t.t === ')') {
      R.pos = i + 1;
      R.snap(') → ( まで順に木に', [], [i]);
      for (;;) {
        const top = R.stk[R.stk.length - 1];
        if (!top) R.fail('対応する ( なし', i);
        if (top.k === 'par') {
          R.stk.pop();
          R.snap('( と ) を外す', [], [top.tok as number, i]);
          break;
        }
        reduce();
      }
    } else R.fail(`${t.txt} の前に演算子なし`, i);
  }
  R.pos = T.length;
  if (want) R.fail('式の途中で終わり', T.length - 1);
  R.snap('式の終わり → 残りを順に木に');
  while (R.stk.length) {
    const top = R.stk[R.stk.length - 1];
    if (top.k === 'par') R.fail(') の不足', top.tok as number);
    reduce();
  }
}

/** シフト還元: 数も演算子も 1 本のスタックに積む */
export function parseSR(R: Rec): void {
  const T = R.toks,
    Q = R.rule;
  let want = true;
  const topOp = (): StackItem | null => {
    for (let k = R.stk.length - 1; k >= 0; k--) if (R.stk[k].k !== 'E') return R.stk[k];
    return null;
  };
  const reduce = () => {
    const a = R.stk.pop() as StackItem,
      o = R.stk.pop() as StackItem,
      tok = o.tok as number;
    if (o.k === 'neg') {
      const n = R.neg(tok, a.node as number);
      R.stk.push({ t: 'E', k: 'E', node: n, tok });
      R.snap('− E を還元', [], [tok], { mk: n });
    } else {
      const l = R.stk.pop() as StackItem,
        n = R.bin(tok, l.node as number, a.node as number);
      R.stk.push({ t: 'E', k: 'E', node: n, tok });
      R.snap(`E ${o.t} E を還元`, [], [tok], { mk: n });
    }
  };
  for (let i = 0; i < T.length; i++) {
    const t = T[i];
    R.pos = i;
    if (want) {
      if (t.t === 'num') {
        R.pos = i + 1;
        const n = R.leaf(i);
        R.stk.push({ t: t.txt, k: 'num', tok: i });
        R.snap(`${t.txt} をシフト`, [], [i]);
        R.stk[R.stk.length - 1] = { t: 'E', k: 'E', node: n, tok: i };
        R.snap(`${t.txt} → E に還元`, [], [i]);
        want = false;
      } else if (t.t === 'neg' || t.t === '(') {
        R.pos = i + 1;
        R.stk.push({ t: t.txt, k: t.t === 'neg' ? 'neg' : 'par', tok: i });
        R.snap(`${t.txt} をシフト`, [], [i]);
      } else R.fail(`${t.txt} の前に数なし`, i);
    } else if (t.t === 'op') {
      if (!R.usable(i)) R.fail('省略した × は使用不可', i);
      R.pos = i + 1;
      for (;;) {
        const top = topOp();
        if (!top || top.k === 'par') break;
        R.cmp++;
        const tk = top.tok as number,
          pa = Q.prec[opOf(T[tk])],
          pb = Q.prec[opOf(t)];
        if (pa > pb || (pa === pb && !Q.right[opOf(t)])) {
          R.snap(`${top.t} は ${t.txt} より先 → 還元`, [tk, i]);
          reduce();
        } else {
          R.snap(`${t.txt} は ${top.t} より先 → シフト`, [tk, i]);
          break;
        }
      }
      R.stk.push({ t: t.txt, k: 'op', tok: i });
      R.snap(`${t.txt} をシフト`, [], [i]);
      want = true;
    } else if (t.t === ')') {
      R.pos = i + 1;
      R.stk.push({ t: ')', k: 'cl', tok: i });
      R.snap(') をシフト', [], [i]);
      R.stk.pop();
      for (;;) {
        const top = topOp();
        if (!top) R.fail('対応する ( なし', i);
        if (top.k === 'par') break;
        R.snap(') の前 → 還元', [top.tok as number, i]);
        reduce();
      }
      const e = R.stk.pop() as StackItem,
        par = R.stk.pop() as StackItem;
      R.stk.push(e);
      R.snap('( E ) を還元', [], [par.tok as number, i]);
    } else R.fail(`${t.txt} の前に演算子なし`, i);
  }
  R.pos = T.length;
  if (want) R.fail('式の途中で終わり', T.length - 1);
  R.snap('式の終わり → 順に還元');
  for (;;) {
    const top = topOp();
    if (!top) break;
    if (top.k === 'par') R.fail(') の不足', top.tok as number);
    reduce();
  }
}

const negStart = (Q: Rule): number => {
  const k = Q.levels.findIndex((l) => l.p >= Q.negMin);
  return k < 0 ? Q.levels.length : k;
};

/** 再帰下降: 順位の弱い処理から順に呼ぶ */
export function parseRD(R: Rec): void {
  const T = R.toks,
    Q = R.rule,
    L = Q.levels;
  const lvl = (l: number): number => {
    if (l === L.length) return atom();
    const v = L[l];
    R.stk.push({ t: `${v.name} の処理`, k: 'call' });
    R.snap(`${v.name} の処理へ`);
    let x = lvl(l + 1);
    for (;;) {
      const i = R.pos,
        t = T[i];
      R.cmp++;
      if (!(t && t.t === 'op' && v.ops.includes(opOf(t)) && R.usable(i))) {
        R.stk.pop();
        R.snap(t ? `${t.txt} は ${v.name} でない → 戻る` : `式の終わり → ${v.name} の処理を終了`, t ? [i] : []);
        return x;
      }
      R.pos = i + 1;
      R.snap(`${t.txt} を読み取り`, [], [i]);
      const y = lvl(v.right ? l : l + 1);
      x = R.bin(i, x, y);
      R.snap(`${t.txt} を木に`, [], [i], { mk: x });
      if (v.right) {
        R.stk.pop();
        R.snap(`${v.name} の処理を終了`);
        return x;
      }
    }
  };
  const atom = (): number => {
    const i = R.pos,
      t = T[i];
    R.stk.push({ t: '数・括弧の処理', k: 'call' });
    R.snap('数・括弧の処理へ');
    if (!t) R.fail('式の途中で終わり', T.length - 1);
    let n: number;
    if (t.t === 'num') {
      R.pos = i + 1;
      n = R.leaf(i);
      R.snap(`${t.txt} を読み取り`, [], [i]);
    } else if (t.t === 'neg') {
      R.pos = i + 1;
      R.snap('− を読み取り', [], [i]);
      const k = lvl(negStart(Q));
      n = R.neg(i, k);
      R.snap('− を木に', [], [i], { mk: n });
    } else if (t.t === '(') {
      R.pos = i + 1;
      R.snap('( → 最初の処理へ', [], [i]);
      n = lvl(0);
      const c = T[R.pos];
      if (c?.t !== ')') R.fail(') の不足', i);
      R.pos++;
      R.snap(') を読み取り', [], [R.pos - 1]);
    } else R.fail(`${t.txt} の前に数なし`, i);
    R.stk.pop();
    return n;
  };
  lvl(0);
  if (R.pos < T.length) R.leftover();
  R.snap('式の終わり');
}

/** Pratt: 必要な順位の下限を渡して呼ぶ */
export function parsePR(R: Rec): void {
  const T = R.toks,
    Q = R.rule;
  const expr = (min: number): number => {
    R.stk.push({ t: `順位 ${min} 以上`, k: 'call' });
    R.snap(`順位 ${min} 以上を読み取り`);
    const i = R.pos,
      t = T[i];
    if (!t) R.fail('式の途中で終わり', T.length - 1);
    let x: number;
    if (t.t === 'num') {
      R.pos = i + 1;
      x = R.leaf(i);
      R.snap(`${t.txt} を読み取り`, [], [i]);
    } else if (t.t === 'neg') {
      R.pos = i + 1;
      R.snap('− を読み取り', [], [i]);
      const k = expr(Q.negMin);
      x = R.neg(i, k);
      R.snap('− を木に', [], [i], { mk: x });
    } else if (t.t === '(') {
      R.pos = i + 1;
      R.snap('( → 順位の下限を 1 へ', [], [i]);
      x = expr(1);
      const c = T[R.pos];
      if (c?.t !== ')') R.fail(') の不足', i);
      R.pos++;
      R.snap(') を読み取り', [], [R.pos - 1]);
    } else R.fail(`${t.txt} の前に数なし`, i);
    for (;;) {
      const j = R.pos,
        o = T[j];
      if (o?.t !== 'op' || !R.usable(j)) break;
      const p = Q.prec[opOf(o)];
      R.cmp++;
      if (p < min) {
        R.snap(`${o.txt} の順位 ${p} < ${min} → 戻る`, [j]);
        break;
      }
      R.pos = j + 1;
      R.snap(`${o.txt} の順位 ${p} ≥ ${min} → 続行`, [j]);
      const y = expr(Q.right[opOf(o)] ? p : p + 1);
      x = R.bin(j, x, y);
      R.snap(`${o.txt} を木に`, [], [j], { mk: x });
    }
    R.stk.pop();
    R.snap('1 段戻る');
    return x;
  };
  expr(1);
  if (R.pos < T.length) R.leftover();
  R.snap('式の終わり');
}

/** バックトラックとパックラット: 「A op A」を先に試し、だめなら戻って「A」を読み直す */
export function parsePeg(R: Rec, useMemo: boolean): void {
  const T = R.toks,
    Q = R.rule,
    L = Q.levels,
    memo = new Map<string, { id: number; end: number } | null>();
  interface Chain {
    vals: number[];
    ops: number[];
  }
  const mark = () => ({ pos: R.pos, roots: R.roots.slice(), stk: R.stk.slice() });
  const rew = (m: ReturnType<typeof mark>, msg: string) => {
    R.back += R.pos - m.pos;
    R.pos = m.pos;
    R.roots = m.roots.slice();
    R.stk = m.stk.slice();
    R.snap(msg, [], [], { backed: true });
  };
  const outer = (l: number): number | null => {
    if (l === L.length) return atom();
    const key = `${l}:${R.pos}`,
      h = useMemo ? memo.get(key) : undefined;
    if (h !== undefined) {
      R.stk.push({ t: `${L[l].name} の結果`, k: 'call' });
      R.snap(`${L[l].name} の結果を再利用`);
      R.stk.pop();
      if (!h) return null;
      R.roots.push(h.id);
      R.pos = h.end;
      R.snap(`字句 ${T[h.end - 1]?.txt ?? ''} まで読み飛ばし`);
      return h.id;
    }
    R.stk.push({ t: `${L[l].name} の処理`, k: 'call' });
    R.snap(`${L[l].name} を試行`);
    const c = inner(l);
    let x: number | null = null;
    if (c) {
      const say = (k: number, n: number) => R.snap(`${R.toks[c.ops[k]].txt} を木に`, [], [c.ops[k]], { mk: n });
      if (L[l].right) {
        x = c.vals[c.vals.length - 1];
        for (let k = c.ops.length - 1; k >= 0; k--) {
          x = R.bin(c.ops[k], c.vals[k], x);
          say(k, x);
        }
      } else {
        x = c.vals[0];
        for (let k = 0; k < c.ops.length; k++) {
          x = R.bin(c.ops[k], x, c.vals[k + 1]);
          say(k, x);
        }
      }
    }
    R.stk.pop();
    if (useMemo) memo.set(key, x == null ? null : { id: x, end: R.pos });
    return x;
  };
  const inner = (l: number): Chain | null => {
    const m = mark(),
      b = outer(l + 1);
    if (b == null) return null;
    const i = R.pos,
      t = T[i];
    R.cmp++;
    if (t && t.t === 'op' && L[l].ops.includes(opOf(t)) && R.usable(i)) {
      R.pos = i + 1;
      R.snap(`${t.txt} を読み取り`, [], [i]);
      const rest = inner(l);
      if (rest) return { vals: [b, ...rest.vals], ops: [i, ...rest.ops] };
    }
    rew(m, `${L[l].name} なし → 戻って読み直し`);
    const b2 = outer(l + 1);
    return b2 == null ? null : { vals: [b2], ops: [] };
  };
  const atom = (): number | null => {
    const i = R.pos,
      t = T[i];
    if (!t) return null;
    if (t.t === 'num') {
      R.pos = i + 1;
      const n = R.leaf(i);
      R.snap(`${t.txt} を読み取り`, [], [i]);
      return n;
    }
    if (t.t === 'neg') {
      R.pos = i + 1;
      R.snap('− を読み取り', [], [i]);
      const k = outer(negStart(Q));
      if (k == null) return null;
      const n = R.neg(i, k);
      R.snap('− を木に', [], [i], { mk: n });
      return n;
    }
    if (t.t === '(') {
      R.pos = i + 1;
      R.snap('( を読み取り', [], [i]);
      const x = outer(0);
      if (x == null) return null;
      const c = T[R.pos];
      if (c?.t !== ')') return null;
      R.pos++;
      R.snap(') を読み取り', [], [R.pos - 1]);
      return x;
    }
    return null;
  };
  /* 戻りながら読むので、いちばん遠くまで読んだ位置でエラーを出す */
  const pegFail = (): never => {
    const k = R.far,
      t = T[k];
    if (!t) {
      const st: number[] = [];
      T.forEach((q, i) => {
        if (q.t === '(') st.push(i);
        if (q.t === ')') st.pop();
      });
      if (st.length) R.fail(') の不足', st[st.length - 1]);
      R.fail('式の途中で終わり', T.length - 1);
    }
    if (t.t === ')') {
      let d = 0;
      for (let i = 0; i < k; i++) d += T[i].t === '(' ? 1 : T[i].t === ')' ? -1 : 0;
      R.fail(d <= 0 ? '対応する ( なし' : ') の前に数なし', k);
    }
    if (t.op === '·' && Q.noImp) R.fail('省略した × は使用不可', k);
    const prev = T[k - 1],
      afterVal = !!prev && (prev.t === 'num' || prev.t === ')');
    if ((t.t === 'num' || t.t === '(') && afterVal) R.fail(`${t.txt} の前に演算子なし`, k);
    R.fail(`${t.txt} の前に数なし`, k);
  };
  const x = outer(0);
  if (x == null || R.pos < T.length) pegFail();
  R.snap('式の終わり');
}
