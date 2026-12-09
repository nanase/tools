/** 式の構文解析のページの定義: 演算子・サンプルの式・順位の決まり・手法・記録の上限 */

/** 二項演算子と符号。· は省略した × */
export type Op = '+' | '-' | '*' | '/' | '^' | '·' | 'neg';
export const BIN_OPS: readonly Op[] = ['+', '-', '*', '/', '^', '·'];

export const SYM: Record<Op, string> = { '+': '+', '-': '−', '*': '×', '/': '÷', '^': '^', '·': '×', neg: '−' };

export const SAMPLES: readonly (readonly [string, string])[] = [
  ['2 + 3 * (4 - 1) ^ 2', '括弧とべき乗'],
  ['1 + 2 * 3', '和と積'],
  ['(1 + 2) * 3', '括弧'],
  ['8 - 3 - 2', '左結合'],
  ['2 ^ 3 ^ 2', '右結合'],
  ['-2 ^ 2', '符号とべき乗'],
  ['6 / 2(1 + 2)', '省略した ×'],
  ['((((1 + 2))))', '深い括弧'],
  ['1 + * 2', 'エラー: 数の不足'],
  ['2 * (3 + 4', 'エラー: 閉じ括弧の不足'],
];

/** 順位の決まり。rank は先に計算するものから順に並べる */
export interface RuleDef {
  id: string;
  name: string;
  rank: Op[][];
  /** 右結合の演算子 */
  right: Op[];
  /** 省略した × を書けない */
  noImp?: boolean;
}
export const RULES: readonly RuleDef[] = [
  { id: 'std', name: '数学の慣習', rank: [['^'], ['neg'], ['*', '/', '·'], ['+', '-']], right: ['^', 'neg'] },
  { id: 'imp', name: '省略した × を優先', rank: [['^'], ['neg'], ['·'], ['*', '/'], ['+', '-']], right: ['^', 'neg'] },
  { id: 'xl', name: 'Excel', rank: [['neg'], ['^'], ['*', '/'], ['+', '-']], right: [], noImp: true },
  { id: 'calc', name: '標準の電卓', rank: [['neg'], ['+', '-', '*', '/', '^', '·']], right: [] },
  {
    id: 'apl',
    name: 'APL',
    rank: [['+', '-', '*', '/', '^', '·', 'neg']],
    right: ['+', '-', '*', '/', '^', '·', 'neg'],
  },
  { id: 'add', name: '+ − を先に', rank: [['^'], ['neg'], ['+', '-'], ['*', '/', '·']], right: ['^', 'neg'] },
];

export type MethodId = 'sy' | 'sr' | 'rd' | 'pr' | 'bt' | 'pk';
export interface MethodDef {
  id: MethodId;
  name: string;
  stack: string;
  ex: string;
}
export const METHODS: readonly MethodDef[] = [
  { id: 'sy', name: '操車場', stack: 'スタック', ex: '2 本のスタックで順位を比べる' },
  { id: 'sr', name: 'シフト還元', stack: 'スタック', ex: '数も記号も 1 本に積む' },
  { id: 'rd', name: '再帰下降', stack: '呼び出しのスタック', ex: '順位ごとの処理を順に呼ぶ' },
  { id: 'pr', name: 'Pratt', stack: '呼び出しのスタック', ex: '必要な順位だけ呼ぶ' },
  { id: 'bt', name: 'バックトラック', stack: '呼び出しのスタック', ex: '失敗すると戻って読み直す' },
  { id: 'pk', name: 'パックラット', stack: '呼び出しのスタック', ex: '読んだ結果を覚えて再利用する' },
];
export const ruleOf = (id: string): RuleDef | undefined => RULES.find((r) => r.id === id);
export const methodOf = (id: string): MethodDef | undefined => METHODS.find((m) => m.id === id);

/** 再生のために残すコマの上限 */
export const CAP = 2500;
/** 数える手順の上限（バックトラックは括弧が深いと指数的に増える） */
export const STEP_LIMIT = 300000;
/** 入力できる式の長さ */
export const MAX_LEN = 60;
