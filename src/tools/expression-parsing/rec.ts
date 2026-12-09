/** 構文解析の記録。手法が共通で使う、木のノード・スタックの中身・1 手ごとのコマ・記録の道具（Rec） */

import { CAP, type Op, STEP_LIMIT } from './defs';
import type { Tok } from './lex';
import type { Rule } from './rule';

export interface Node {
  id: number;
  kind: 'num' | 'bin' | 'neg';
  tok: number;
  kids: number[];
  v?: number;
  op?: Op;
  txt: string;
}
export interface StackItem {
  t: string;
  k: 'op' | 'neg' | 'par' | 'num' | 'E' | 'cl' | 'call';
  tok?: number;
  node?: number;
}
export interface Frame {
  /** 次に読む字句 */
  pos: number;
  /** 組んでいる途中の木の根 */
  roots: number[];
  stk: StackItem[];
  say: string;
  /** 比べている字句 */
  r: number[];
  /** 木に足した字句（計算では計算している字句） */
  w: number[];
  cmp: number;
  back: number;
  maxS: number;
  step: number;
  /** 今足した木の丸 */
  mk?: number;
  /** エラーの字句 */
  bad?: number;
  /** 読む位置を戻した */
  backed?: boolean;
  /** 計算した丸の値（計算の工程） */
  vals?: Map<number, number>;
  /** 計算した丸（計算の工程） */
  hot?: number;
}
export class Fail extends Error {}
export class Rec {
  nodes: Node[] = [];
  roots: number[] = [];
  stk: StackItem[] = [];
  pos = 0;
  F: Frame[] = [];
  cmp = 0;
  back = 0;
  maxS = 0;
  steps = 0;
  err: string | null = null;
  errTok = -1;
  far = 0;
  trunc = false;
  aborted = false;
  constructor(
    readonly toks: Tok[],
    readonly rule: Rule,
  ) {}
  snap(say: string, r: number[] = [], w: number[] = [], ex: Partial<Frame> = {}): void {
    this.steps++;
    if (this.steps > STEP_LIMIT) {
      this.steps = STEP_LIMIT;
      this.aborted = true;
      throw new Fail('打ち切り');
    }
    this.maxS = Math.max(this.maxS, this.stk.length);
    this.far = Math.max(this.far, this.pos);
    if (this.F.length >= CAP) {
      this.trunc = true;
      return;
    }
    this.F.push(this.frame(say, r, w, ex));
  }
  frame(say: string, r: number[] = [], w: number[] = [], ex: Partial<Frame> = {}): Frame {
    return {
      pos: this.pos,
      roots: this.roots.slice(),
      stk: this.stk.slice(),
      say,
      r,
      w,
      cmp: this.cmp,
      back: this.back,
      maxS: this.maxS,
      step: this.steps,
      ...ex,
    };
  }
  leaf(tok: number): number {
    const id = this.nodes.length,
      t = this.toks[tok];
    this.nodes.push({ id, kind: 'num', tok, kids: [], v: t.v, txt: t.txt });
    this.roots.push(id);
    return id;
  }
  bin(tok: number, l: number, r: number): number {
    const id = this.nodes.length,
      o = this.toks[tok];
    this.nodes.push({ id, kind: 'bin', tok, kids: [l, r], op: o.op, txt: o.txt });
    const i = this.roots.indexOf(l);
    this.roots.splice(this.roots.indexOf(r), 1);
    this.roots[i] = id;
    return id;
  }
  neg(tok: number, k: number): number {
    const id = this.nodes.length;
    this.nodes.push({ id, kind: 'neg', tok, kids: [k], op: 'neg', txt: '−' });
    this.roots[this.roots.indexOf(k)] = id;
    return id;
  }
  fail(msg: string, tok: number): never {
    this.err = msg;
    this.errTok = tok;
    this.snap(`エラー: ${msg}`, [], [], { bad: tok });
    throw new Fail(msg);
  }
  usable(i: number): boolean {
    const t = this.toks[i];
    return !!t && t.t === 'op' && !(t.op === '·' && this.rule.noImp);
  }
  /** 読み終わらなかった字句のエラー */
  leftover(): never {
    const t = this.toks[this.pos];
    this.fail(
      t.t === ')' ? '対応する ( なし' : t.t === 'op' ? '省略した × は使用不可' : `${t.txt} の前に演算子なし`,
      this.pos,
    );
  }
}
