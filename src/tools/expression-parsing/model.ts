/**
 * 式の構文解析のページのモデル。字句解析・構文解析・計算を 1 手ずつ記録する。図と音は記録を再生する。
 * 手法が違っても、同じ規則なら同じ木になる
 */

import type { MethodDef, MethodId, Op, RuleDef } from './defs';
import { methodOf } from './defs';
import { type LexFrame, lexIt, type Tok } from './lex';
import { parsePeg, parsePR, parseRD, parseSR, parseSY } from './parse';
import { Fail, type Frame, type Node, Rec } from './rec';
import { compileRule, type Rule } from './rule';

/** 値の表示。割り切れない値は 6 桁、負の値は − を付ける */
export function fmt(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return 'エラー';
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
  const a = Math.abs(v),
    s =
      Number.isInteger(v) && a < 1e12
        ? String(a)
        : a >= 1e12 || a < 1e-4
          ? a.toExponential(3)
          : String(Number(a.toPrecision(6)));
  return (v < 0 ? '−' : '') + s;
}
function applyOp(op: Op, a: number, b: number): number {
  if (op === '+') return a + b;
  if (op === '-') return a - b;
  if (op === '*' || op === '·') return a * b;
  if (op === '/') return b === 0 ? Number.NaN : a / b;
  return a ** b;
}

export interface Trace {
  src: string;
  /** 正規化した式 */
  s: string;
  toks: Tok[];
  lex: LexFrame[];
  parse: Frame[];
  calc: Frame[];
  rule: Rule;
  method: MethodDef;
  nodes: Node[];
  /** 数の字句 → 左から何番目の葉か */
  leafIdx: Map<number, number>;
  /** 計算した順の丸 */
  order: number[];
  depth: number;
  root: number | null;
  ans: number | null;
  err: string | null;
  errTok: number;
  steps: number;
  aborted: boolean;
  trunc: boolean;
  maxS: number;
  cmp: number;
  back: number;
}

function finish(tr: Trace, R: Rec): void {
  const N = R.nodes,
    T = tr.toks;
  tr.nodes = N;
  T.forEach((t, i) => {
    if (t.t === 'num') tr.leafIdx.set(i, tr.leafIdx.size);
  });
  const last = tr.parse[tr.parse.length - 1],
    root = R.err || R.aborted ? null : last.roots[0];
  const depth = (id: number, d = 1): number => Math.max(d, ...N[id].kids.map((k) => depth(k, d + 1)));
  tr.root = root;
  tr.depth = root == null ? Math.max(1, ...last.roots.map((r) => depth(r))) : depth(root);
  if (root == null) return;
  const vals = new Map<number, number>(),
    base = { pos: T.length, roots: [root], stk: [], cmp: R.cmp, back: R.back, maxS: R.maxS, step: R.steps },
    leaves = new Set<number>();
  const collect = (id: number): void => {
    if (N[id].kind === 'num') leaves.add(id);
    N[id].kids.forEach(collect);
  };
  collect(root);
  for (const id of leaves) vals.set(id, N[id].v as number);
  tr.calc.push({ ...base, say: '葉は書かれた数がそのまま値', r: [], w: [], vals: new Map(vals) });
  let evalErr = false;
  const walk = (id: number): number => {
    const n = N[id];
    if (n.kind === 'num') return n.v as number;
    const xs = n.kids.map(walk),
      v = n.kind === 'neg' ? -xs[0] : applyOp(n.op as Op, xs[0], xs[1]);
    if (Number.isNaN(v)) evalErr = true;
    vals.set(id, v);
    tr.order.push(id);
    tr.calc.push({
      ...base,
      say: n.kind === 'neg' ? `−(${fmt(xs[0])}) = ${fmt(v)}` : `${fmt(xs[0])} ${n.txt} ${fmt(xs[1])} = ${fmt(v)}`,
      r: n.kids.map((k) => N[k].tok),
      w: [n.tok],
      hot: id,
      vals: new Map(vals),
    });
    return v;
  };
  const v = walk(root);
  tr.ans = evalErr ? Number.NaN : v;
}

/** 式を字句解析・構文解析・計算まで通して記録する */
export function build(src: string, ruleDef: RuleDef, methodId: MethodId): Trace {
  const lx = lexIt(src),
    rule = compileRule(ruleDef),
    R = new Rec(lx.toks, rule);
  const tr: Trace = {
    src,
    s: lx.s,
    toks: lx.toks,
    lex: lx.F,
    parse: [],
    calc: [],
    rule,
    method: methodOf(methodId) as MethodDef,
    nodes: [],
    leafIdx: new Map(),
    order: [],
    depth: 1,
    root: null,
    ans: null,
    err: lx.err,
    errTok: -1,
    steps: 0,
    aborted: false,
    trunc: false,
    maxS: 0,
    cmp: 0,
    back: 0,
  };
  if (lx.err) {
    tr.parse = [R.frame(`エラー: ${lx.err}`)];
    return tr;
  }
  try {
    /* 最初のコマは読み始める前の状態なので、手順に数えない */
    R.F.push(R.frame('字句を左から読み取り'));
    if (!lx.toks.length) R.fail('式なし', -1);
    if (methodId === 'sy') parseSY(R);
    else if (methodId === 'sr') parseSR(R);
    else if (methodId === 'rd') parseRD(R);
    else if (methodId === 'pr') parsePR(R);
    else parsePeg(R, methodId === 'pk');
  } catch (e) {
    if (!(e instanceof Fail)) throw e;
  }
  /* 残せなかった手順の結果も、最後のコマで見せる */
  if (R.aborted) R.F.push(R.frame('打ち切り'));
  else if (R.trunc)
    R.F.push(
      R.frame(R.err ? `エラー: ${R.err}` : '式の終わり', [], [], {
        bad: R.errTok >= 0 ? R.errTok : undefined,
      }),
    );
  Object.assign(tr, {
    parse: R.F,
    err: R.err,
    errTok: R.errTok,
    steps: R.steps,
    aborted: R.aborted,
    trunc: R.trunc,
    maxS: R.maxS,
    cmp: R.cmp,
    back: R.back,
  });
  finish(tr, R);
  return tr;
}

/** 木を括弧の文字列にする（試験と比較用） */
export function sexpr(tr: Trace, id = tr.root as number): string {
  const n = tr.nodes[id];
  return n.kind === 'num' ? n.txt : `(${n.op} ${n.kids.map((k) => sexpr(tr, k)).join(' ')})`;
}
