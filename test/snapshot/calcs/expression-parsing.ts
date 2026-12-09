/**
 * expression-parsing の計算の固定。defs（定義）・lex（字句解析）・rec（記録の道具）・parse（6 つの構文解析の手法）・rule（順位の決まり・順位の編集）・model（計算）・tones（音の高さ）。
 * 手法ごとの記録は、結果・手順の数・コマの並びのハッシュを 1 行にして固定する。
 * 対象外: fig（描画）・params
 */
import { createHash } from 'node:crypto';
import {
  CAP,
  MAX_LEN,
  METHODS,
  type MethodId,
  methodOf,
  RULES,
  ruleOf,
  SAMPLES,
  STEP_LIMIT,
  SYM,
} from '../../../src/tools/expression-parsing/defs';
import { lexIt } from '../../../src/tools/expression-parsing/lex';
import { build, fmt, sexpr, type Trace } from '../../../src/tools/expression-parsing/model';
import { checkRule, compileRule, setAssoc, swapRows } from '../../../src/tools/expression-parsing/rule';
import { calcTones, lexTones, parseTones, semiOf, TONE_VM } from '../../../src/tools/expression-parsing/tones';
import type { Scenes } from '../support';

const scenes: Scenes = {};
const rule = (id: string) => ruleOf(id) ?? RULES[0];
const sha = (s: string): string => createHash('sha1').update(s).digest('hex').slice(0, 10);

/** 記録を 1 行にする: 結果・数・コマの並びのハッシュ */
function line(tr: Trace): string {
  const parse = tr.parse.map(
    (f) =>
      `${f.pos}:${f.roots.join(',')}:${f.stk.map((s) => `${s.k}${s.t}${s.tok ?? ''}${s.node ?? ''}`).join('')}:${f.r}:${f.w}:${f.cmp}:${f.back}:${f.maxS}:${f.step}:${f.mk}:${f.bad}:${f.backed}:${f.say}`,
  );
  const calc = tr.calc.map((f) => `${f.hot}:${[...(f.vals ?? [])].join(',')}:${f.say}`);
  const nodes = tr.nodes.map((n) => `${n.id}${n.kind}${n.tok}${n.kids}${n.v ?? ''}${n.op ?? ''}${n.txt}`);
  const tree = tr.root == null ? 'root=null' : sexpr(tr);
  return [
    tr.err ? `err=${tr.err}@${tr.errTok}` : `ans=${fmt(tr.ans)}`,
    tree.length > 50 ? `tree#${sha(tree)}` : tree,
    `s${tr.steps} c${tr.cmp} b${tr.back} m${tr.maxS} d${tr.depth} f${tr.parse.length}/${tr.calc.length}/${tr.lex.length}`,
    tr.aborted ? 'abort' : '',
    tr.trunc ? 'trunc' : '',
    `#${sha([parse.join('¶'), calc.join('¶'), nodes.join('¶'), tr.order, [...tr.leafIdx]].join('|'))}`,
  ]
    .filter(Boolean)
    .join(' ');
}

scenes['model/定数と一覧'] = () => ({
  SYM,
  SAMPLES,
  RULES,
  METHODS,
  CAP,
  STEP_LIMIT,
  MAX_LEN,
  ruleOf: [ruleOf('xl')?.name, ruleOf('なし')],
  methodOf: [methodOf('pk')?.name, methodOf('なし')],
});
scenes['model/compileRule 全部'] = () =>
  Object.fromEntries(
    RULES.map((r) => {
      const c = compileRule(r);
      return [
        r.id,
        JSON.stringify({ prec: c.prec, right: c.right, levels: c.levels, negMin: c.negMin, noImp: c.noImp }),
      ];
    }),
  );

/* lexIt */
scenes['model/lexIt'] = () => {
  const out: Record<string, unknown> = {};
  for (const s of [
    '1 + 2',
    '2 ** 3 × 4 ÷ 5 − 6',
    '-(3)',
    '6 / 2(1 + 2)',
    '(1)(2)',
    '3.14 * .5',
    '１＋２',
    '1 + a',
    '',
    '1..2',
  ]) {
    const r = lexIt(s);
    out[JSON.stringify(s)] = {
      s: r.s,
      err: r.err,
      toks: r.toks,
      n: r.F.length,
      先頭: r.F[0],
      末尾: r.F[r.F.length - 1],
    };
  }
  return out;
};

/* build: 例題 × 手法（数学の慣習） */
scenes['model/build 例題×手法'] = () => {
  const out: Record<string, string> = {};
  for (const [src] of SAMPLES) for (const m of METHODS) out[`${src} / ${m.id}`] = line(build(src, rule('std'), m.id));
  return out;
};
scenes['model/build 決まり×手法'] = () => {
  const out: Record<string, string> = {};
  for (const src of ['2 + 3 * (4 - 1) ^ 2', '-2 ^ 2 + 1', '6 / 2(1 + 2)', '8 - 3 * 2 ^ 2 ^ 1 - -1'])
    for (const r of RULES)
      for (const m of ['sy', 'pr'] as MethodId[]) out[`${src} / ${r.id} / ${m}`] = line(build(src, r, m));
  return out;
};
scenes['model/build 計算の境目'] = () => {
  const out: Record<string, string> = {};
  for (const src of ['1 / 0', '0 / 0 + 1', '2 ^ 1000', '2 ^ 0.5', '1 / 3', '10 ^ 15 + 0.00001', '-3 ^ 0.5', '1e5'])
    out[src] = line(build(src, rule('std'), 'pr'));
  return out;
};
scenes['model/build 深い括弧と長い式'] = () => {
  const out: Record<string, string> = {};
  const deep = `${'('.repeat(14)}1 + 2${')'.repeat(14)}`;
  const long = Array.from({ length: 29 }, (_, i) => i + 1).join(' + ');
  for (const m of METHODS) {
    out[`深い ${m.id}`] = line(build(deep, rule('std'), m.id));
    out[`長い ${m.id}`] = line(build(long, rule('std'), m.id));
  }
  return out;
};
scenes['model/build 空と閉じ括弧'] = () => {
  const out: Record<string, string> = {};
  for (const src of ['', '   ', ')', '()', '1 2', '1 +', '* 1', '(1 + 2))'])
    out[JSON.stringify(src)] = line(build(src, rule('std'), 'sr'));
  return out;
};
scenes['model/build フレームの中身'] = () => {
  const tr = build('1 + 2 * 3', rule('std'), 'sy');
  return {
    parse: tr.parse.map(
      (f) =>
        `pos ${f.pos} roots [${f.roots}] stk [${f.stk.map((x) => `${x.k}:${x.t}`)}] r [${f.r}] w [${f.w}] cmp ${f.cmp} mk ${f.mk} ${f.say}`,
    ),
    calc: tr.calc.map((f) => `hot ${f.hot} vals [${[...(f.vals ?? [])]}] r [${f.r}] w [${f.w}] ${f.say}`),
    nodes: tr.nodes.map((n) => `${n.id} ${n.kind} tok ${n.tok} kids [${n.kids}] v ${n.v} op ${n.op} ${n.txt}`),
    toks: tr.toks.map((t) => `${t.t}:${t.txt}:${t.v}:${t.op}:${t.imp}`),
  };
};

/* 順位の編集 */
scenes['model/checkRule'] = () => ({
  正しい: checkRule(rule('std')),
  noImp: checkRule({ rank: rule('xl').rank, right: [], noImp: true }),
  null: checkRule(null),
  配列でない: checkRule({ rank: 'x', right: [] }),
  演算子が足りない: checkRule({ rank: [['+']], right: [] }),
  重複: checkRule({ rank: [['+', '+', '-', '*', '/', '^', '·'], ['neg']], right: [] }),
  右結合が範囲外: checkRule({ rank: rule('std').rank, right: ['%'] }),
  文字列: checkRule('std'),
});
scenes['model/swapRows と setAssoc'] = () => {
  const d = rule('std');
  const before = JSON.stringify(d);
  return {
    swap: swapRows(d, 0, 3),
    右結合にする: setAssoc(d, 3, true),
    左結合にする: setAssoc(d, 0, false),
    変えない: JSON.stringify(d) === before,
    結果の計算: line(build('2 ^ 3 ^ 2 + 1', swapRows(d, 0, 3), 'sy')),
  };
};

/* 音 */
scenes['model/semiOf と TONE_VM'] = () => ({
  semi: Array.from({ length: 24 }, (_, i) => semiOf(i - 1)),
  TONE_VM,
});
scenes['model/音 3 つ'] = () => {
  const tr = build('1 + 2 * (3 - 1)', rule('std'), 'sy');
  const bad = build('1 + * 2', rule('std'), 'sy');
  const bt = build('(1 + 2) * 3', rule('std'), 'bt');
  return {
    parse: tr.parse.map(parseTones),
    'parse エラー': bad.parse.map(parseTones),
    'parse 戻る': bt.parse.map(parseTones).slice(0, 40),
    calc: tr.calc.map((f) => calcTones(tr, f)),
    lex: tr.lex.map((f) => lexTones(f, tr.s.length)),
    'lex エラー': lexIt('1 + a').F.map((f) => lexTones(f, 5)),
    'lex 空': lexTones(tr.lex[0], 0),
  };
};
export default scenes;
