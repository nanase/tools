/** 順位の決まりの実行用への変換と、順位の編集（保存した決まりの確認・行の入れ替え・結合の向き） */

import { BIN_OPS, type Op, type RuleDef, SYM } from './defs';

interface Level {
  ops: Op[];
  p: number;
  right: boolean;
  name: string;
}
export interface Rule {
  def: RuleDef;
  prec: Record<string, number>;
  right: Record<string, boolean>;
  /** 二項演算子の段（後で計算するものが先頭） */
  levels: Level[];
  /** 符号の後ろで読む順位の下限 */
  negMin: number;
  noImp: boolean;
}
export function compileRule(def: RuleDef): Rule {
  const prec: Record<string, number> = {},
    right: Record<string, boolean> = {},
    rows = def.rank;
  rows.forEach((row, i) => {
    for (const op of row) {
      prec[op] = rows.length - i;
      right[op] = def.right.includes(op);
    }
  });
  const levels = rows
    .map((row, i) => ({ ops: row.filter((o) => o !== 'neg'), p: rows.length - i }))
    .filter((l) => l.ops.length)
    .reverse()
    .map((l) => ({
      ...l,
      right: l.ops.some((o) => right[o]),
      name: [...new Set(l.ops.map((o) => SYM[o]))].join(' '),
    }));
  return { def, prec, right, levels, negMin: prec.neg + (right.neg ? 0 : 1), noImp: !!def.noImp };
}

/** 保存した決まりが使えるか調べ、使えなければ null を返す */
export function checkRule(v: unknown): RuleDef | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Partial<RuleDef>;
  if (!Array.isArray(o.rank) || !Array.isArray(o.right)) return null;
  const all = o.rank.flat();
  if (all.length !== BIN_OPS.length + 1 || new Set(all).size !== all.length) return null;
  if (![...BIN_OPS, 'neg'].every((p) => all.includes(p as Op))) return null;
  if (!o.right.every((p) => all.includes(p))) return null;
  return { id: 'custom', name: '編集中', rank: o.rank, right: o.right, noImp: !!o.noImp };
}
/** 順位を入れ替えた決まりを作る。i と j は rank の行 */
export function swapRows(d: RuleDef, i: number, j: number): RuleDef {
  const rank = d.rank.map((r) => r.slice());
  [rank[i], rank[j]] = [rank[j], rank[i]];
  return { id: 'custom', name: '編集中', rank, right: d.right.slice(), noImp: d.noImp };
}
/** 行の結合を変えた決まりを作る */
export function setAssoc(d: RuleDef, i: number, right: boolean): RuleDef {
  const row = d.rank[i],
    keep = d.right.filter((o) => !row.includes(o));
  return {
    id: 'custom',
    name: '編集中',
    rank: d.rank.map((r) => r.slice()),
    right: right ? [...keep, ...row] : keep,
    noImp: d.noImp,
  };
}
