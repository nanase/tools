/**
 * regex の計算の固定。model.ts の構文解析（構文木・命令列・エラーの位置）・5 つの照合方式（バックトラック・
 * メモ化・NFA・遅延 DFA・DFA）の手順の数とコマ・プリセット・analyze と replaceAll。
 * 構文木と命令列は関数を持つので、節の位置・種類と、各節が一致する文字の一覧に直して固定する。
 * 対象外は fig.ts（図の描画）・client.ts・params.ts
 */

import {
  type Analysis,
  analyze,
  DFA_MAX,
  ENGINES,
  type EngineId,
  engineOf,
  type Frame,
  isErr,
  OTHER,
  PAT_MAX,
  PRESETS,
  parseRe,
  type Regex,
  type Run,
  replaceAll,
  runBT,
  runNFA,
  STEP_MAX,
  TEXT_MAX,
} from '../../../src/tools/regex/model';
import { type Scenes, str } from '../support';

/** 各節が一致するかを確かめる文字（クラスの動作を見る） */
const PROBE = ['a', 'A', 'b', '1', '_', ' ', '-', '.', '\n', 'é', '😀'];
const probe = (t: ((c: string | undefined) => boolean) | undefined): string =>
  t ? PROBE.map((c) => (t(c) ? '1' : '0')).join('') + (t(undefined) ? '1' : '0') : '';

/** Regex の要約（関数を除く） */
const reSum = (re: Regex) => ({
  meta: `src=${JSON.stringify(re.src)} ng${re.ng} ref${+re.hasRef} as${+re.hasAs} ml${+re.ml} ic${+re.ic} ncap${re.ncap} rowOf[${re.rowOf.join(',')}]`,
  atoms: re.atoms.map((a) => `${a.t}:${a.s}-${a.e}${a.n !== undefined ? `#${a.n}` : ''} ${probe(a.test)}`).join(' | '),
  P: re.P.map((i, k) =>
    [
      k,
      i.op,
      i.as ?? '',
      i.k ?? '',
      i.n ?? '',
      i.x ?? '',
      i.y ?? '',
      i.node ? `${i.node.t}${i.node.s}-${i.node.e}` : '',
    ].join(' '),
  ).join(' | '),
});
const treeOf = (n: Regex['ast']): string =>
  `${n.t}${n.s}-${n.e}${n.n !== undefined ? `#${n.n}` : ''}${n.min !== undefined ? `{${n.min},${n.max}${n.lazy ? '?' : ''}}` : ''}(${[...(n.xs ?? []), ...(n.x ? [n.x] : [])].map(treeOf).join(' ')})`;

const KINDS = ['start', 'ok', 'ng', 'aok', 'memo', 'back', 'fail', 'match', 'nfa', 'build', 'found'];
/** 照合の記録の要約: 数・コマの種類ごとの数・一致・先頭と末尾のコマ・全コマの数値の並び（ハッシュで違いを見る） */
const frameLine = (f: Frame): string =>
  [
    f.k,
    f.pos,
    f.st,
    f.pc,
    f.d,
    f.steps,
    f.back,
    f.mc,
    f.len ?? '',
    f.th ? f.th.map((t) => `${t.pc}.${t.st}`).join(',') : '',
    f.hits?.join('') ?? '',
    f.isNew ?? '',
    f.cached ?? '',
    f.states ?? '',
    f.ci ?? '',
    f.ds ?? '',
    f.to ?? '',
  ].join(' ');
/** 実行の要約。full のときだけ、先頭と末尾のコマを文字で添える（数列のハッシュは常に入る） */
const runSum = (r: Run, full = true) => ({
  概要: [
    `steps${r.steps}`,
    `back${r.back}`,
    r.aborted ? '打ち切り' : '',
    `深さ${r.maxDepth}`,
    `スレッド${r.maxTh}`,
    r.states !== undefined ? `状態${r.states}` : '',
    r.unsup ? `非対応:${r.unsup}` : '',
    r.alpha ? `文字${r.alpha.join('')}` : '',
    r.dsets ? `集合${r.dsets.length}` : '',
    `一致[${r.matches.map((m) => `${m.s}-${m.e}(${m.caps.join(',')})`).join(' ')}]`,
    `コマ${r.fr.length}`,
    KINDS.map((k) => [k, r.fr.filter((f) => f.k === k).length])
      .filter(([, n]) => n)
      .map(([k, n]) => `${k}${n}`)
      .join(','),
  ].join(' '),
  ...(full ? { 先頭: r.fr.slice(0, 3).map(frameLine), 末尾: r.fr.slice(-2).map(frameLine) } : {}),
  数列: r.fr.flatMap((f) => [KINDS.indexOf(f.k), f.pos, f.st, f.pc, f.d, f.steps, f.back, f.mc, f.th?.length ?? -1]),
});
const must = (src: string, flags = ''): Regex => {
  const r = parseRe(src, flags);
  if (isErr(r)) throw new Error(`parse: ${src}: ${r.err}`);
  return r;
};

const scenes: Scenes = {};

scenes['model/定数'] = () => ({ STEP_MAX, DFA_MAX, PAT_MAX, TEXT_MAX, OTHER: OTHER.charCodeAt(0) });

/* 構文解析 */
const OKS: [string, string][] = [
  ['abc', ''],
  ['a|b|c', ''],
  ['a*', ''],
  ['a+?', ''],
  ['a{2,4}', ''],
  ['a{3}', ''],
  ['a{2,}', ''],
  ['(a)(b)(c)', ''],
  ['(?:ab)+', ''],
  ['(a|b)*abb', ''],
  ['[a-c]+', ''],
  ['[^a-c]', ''],
  ['[a-c]', 'i'],
  ['[\\d_-]', ''],
  ['[\\w.]+@\\w+\\.\\w+', ''],
  ['\\d{3}-\\d{4}', ''],
  ['\\bfoo\\b', ''],
  ['\\Bx', ''],
  ['^a$', ''],
  ['^a$', 'm'],
  ['.+', ''],
  ['(a)\\1', ''],
  ['\\n\\t\\r', ''],
  ['\\(\\)\\[\\]', ''],
  ['(a*)*', ''],
  ['(a|)*b', ''],
  ['Abc', 'i'],
  ['', ''],
  ['()', ''],
  ['a{0}', ''],
  ['x{30}', ''],
];
scenes['model/parseRe 正しいパターン'] = () =>
  Object.fromEntries(
    OKS.map(([s, f]) => {
      const r = must(s, f);
      return [`${s} /${f}`, { ...reSum(r), 木: treeOf(r.ast) }];
    }),
  );
const ERRS: [string, string][] = [
  ['*a', ''],
  ['+', ''],
  ['?', ''],
  ['(a', ''],
  ['a)', ''],
  ['(?=a)', ''],
  ['(?<n>a)', ''],
  ['[a', ''],
  ['[a-', ''],
  ['[z-a]', ''],
  ['[\\d-z]', ''],
  ['a{3,2}', ''],
  ['a{31}', ''],
  ['a{1,31}', ''],
  ['\\', ''],
  ['[\\', ''],
  ['\\1', ''],
  ['(a)\\2', ''],
  ['^*', ''],
  ['\\b+', ''],
  ['a'.repeat(61), ''],
  ['a'.repeat(60), ''],
];
scenes['model/parseRe エラー'] = () =>
  Object.fromEntries(
    ERRS.map(([s, f]) => {
      const r = parseRe(s, f);
      return [
        `${s.length > 12 ? `${s.slice(0, 12)}…(${s.length})` : s} /${f}`,
        isErr(r) ? { err: r.err, at: r.at } : `ok ${r.P.length}`,
      ];
    }),
  );
scenes['model/parseRe の探り文字'] = () =>
  Object.fromEntries(
    [
      ['.', ''],
      ['\\d', ''],
      ['\\D', ''],
      ['\\w', ''],
      ['\\W', ''],
      ['\\s', ''],
      ['\\S', ''],
      ['a', 'i'],
      ['[a-z]', 'i'],
      ['[A-Z]', 'i'],
      ['[^\\w ]', ''],
      ['[.-]', ''],
      ['[\\n]', ''],
      ['[a\\-z]', ''],
    ].map(([s, f]) => [`${s} /${f}`, probe(must(s, f).atoms[0].test)]),
  );

/* 照合 */
const TEXTS = {
  普通: ['abc', 'xabcx'],
  選択: ['a|b', 'cab'],
  繰り返し: ['a+', 'baaac aa'],
  最長: ['<.+>', '<b>x</b>と<i>y</i>'],
  最短: ['<.+?>', '<b>x</b>と<i>y</i>'],
  グループ: ['(a)(b)?', 'ab a'],
  後方参照: ['(\\w+) \\1', 'is is a pen pen'],
  境界: ['\\bis\\b', 'this is'],
  行頭: ['^a', 'a\na'],
  空に一致: ['a*', 'baa'],
  空の繰り返し: ['(a*)*b', 'aab'],
  一致なし: ['xyz', 'abc'],
} as const;
const engineRuns = (pat: string, text: string, flags = '', full = false) => {
  const re = must(pat, flags);
  return Object.fromEntries(ENGINES.map((e) => [e.id, runSum(e.run(re, text), full)]));
};
for (const [name, [pat, text]] of Object.entries(TEXTS))
  scenes[`model/照合 ${name}`] = () => engineRuns(pat, text, '', name === '普通');
scenes['model/照合 行頭 m フラグ'] = () => engineRuns('^a$', 'a\nab\na', 'm');
scenes['model/照合 大文字と小文字'] = () => engineRuns('abc', 'xABCx abc', 'i');
scenes['model/照合 空の文章'] = () => ({ ...engineRuns('a*', '', '', true), 空パターン: engineRuns('', 'ab') });
scenes['model/メモ化の差'] = () => {
  const re = must('(a+)+b'),
    t = 'a'.repeat(10);
  return {
    素: ((r) => ({ steps: r.steps, back: r.back, aborted: r.aborted, 一致: r.matches.length, コマ: r.fr.length }))(
      runBT(re, t, false),
    ),
    メモ化: ((r) => ({ steps: r.steps, back: r.back, aborted: r.aborted, 一致: r.matches.length, コマ: r.fr.length }))(
      runBT(re, t, true),
    ),
    後方参照つきでメモ化: ((r) => ({ steps: r.steps, back: r.back, 一致: r.matches.length }))(
      runBT(must('(a+)\\1'), 'aaaa', true),
    ),
  };
};
scenes['model/破滅的バックトラック'] = () => {
  const re = must('(a+)+b');
  const run = (n: number) => {
    const r = runBT(re, 'a'.repeat(n), false);
    return { n, steps: r.steps, back: r.back, aborted: r.aborted, maxDepth: r.maxDepth, コマ: r.fr.length };
  };
  return {
    成長: [6, 8, 10, 12].map(run),
    打ち切り: run(30),
    NFA: ((r) => ({ steps: r.steps, maxTh: r.maxTh }))(runNFA(re, 'a'.repeat(30), 'nfa')),
  };
};
scenes['model/DFA の状態の増加'] = () => {
  const out: Record<string, unknown> = {};
  for (const k of [1, 3, 5, 8, 10, 12]) {
    const re = must(`(a|b)*a(a|b){${k}}`),
      text = 'abbabaababbaab'.slice(0, 12);
    const d = runNFA(re, text, 'dfa'),
      l = runNFA(re, text, 'ldfa');
    out[`k${k}`] = {
      dfa: [d.states ?? null, d.unsup ?? null, d.steps, d.fr.length, d.matches.length],
      ldfa: [l.states ?? null, l.unsup ?? null, l.steps, l.fr.length, l.matches.length],
    };
  }
  return out;
};
scenes['model/DFA の非対応'] = () => ({
  後方参照: Object.fromEntries(
    (['nfa', 'ldfa', 'dfa'] as const).map((k) => [
      k,
      ((r) => ({ unsup: r.unsup ?? null, steps: r.steps, コマ: r.fr.length, matches: r.matches.length }))(
        runNFA(must('(a)\\1'), 'aa', k),
      ),
    ]),
  ),
  境界: Object.fromEntries(
    (['nfa', 'ldfa', 'dfa'] as const).map((k) => [
      k,
      ((r) => ({ unsup: r.unsup ?? null, steps: r.steps, コマ: r.fr.length, matches: r.matches.length }))(
        runNFA(must('\\bis\\b'), 'this is', k),
      ),
    ]),
  ),
});
scenes['model/NFA の詳細'] = () => {
  const re = must('(a|b)*abb'),
    t = 'aabbabb';
  const r = runNFA(re, t, 'nfa'),
    d = runNFA(re, t, 'dfa');
  return {
    nfa全コマ: r.fr.slice(0, 12).map(frameLine),
    nfa: runSum(r),
    dfaの集合: d.dsets,
    dfa全コマ: d.fr.slice(0, 14).map(frameLine),
    dfaの文字: d.alpha,
  };
};
scenes['model/BT の詳細'] = () => {
  const re = must('(a|ab)(c|bcd)(d*)'),
    r = runBT(re, 'abcd', false);
  return { 全コマ: r.fr.map(frameLine), matches: r.matches };
};

/* 方式の表・プリセット・analyze・置換 */
scenes['model/ENGINES'] = () => ({
  表: ENGINES.map((e) => [e.id, e.name, e.who].join(' / ')),
  engineOf: ['bt', 'memo', 'nfa', 'ldfa', 'dfa', 'nothing'].map((id) => engineOf(id)?.id ?? null),
});
scenes['model/PRESETS'] = () => ({
  表: PRESETS.map((p) => [p.name, p.pat, p.text.length, p.rep].join(' / ')),
  結果: Object.fromEntries(
    PRESETS.map((p) => {
      const a = analyze(p.pat, p.text);
      if (isErr(a)) return [p.name, a];
      return [
        p.name,
        {
          一致: a.matches.map((m) => `${m.s}-${m.e}`),
          方式: Object.fromEntries(
            (Object.keys(a.runs) as EngineId[]).map((k) => [
              k,
              [a.runs[k].steps, a.runs[k].back, a.runs[k].aborted, a.runs[k].unsup ?? '', a.runs[k].fr.length],
            ]),
          ),
          置換: replaceAll(p.text, a.matches, p.rep).out,
        },
      ];
    }),
  ),
});
scenes['model/analyze'] = () => {
  const brief = (a: Analysis | ReturnType<typeof analyze>) =>
    isErr(a as never)
      ? a
      : {
          一致: (a as Analysis).matches.map((m) => `${m.s}-${m.e}[${m.caps.join(',')}]`),
          方式の数: Object.keys((a as Analysis).runs).length,
        };
  return {
    正常: brief(analyze('(\\d+)-(\\d+)', 'tel 03-1234 04-5678')),
    エラー: analyze('(', 'x'),
    フラグ: brief(analyze('ab', 'AB ab', 'i')),
    空の文章: brief(analyze('a', '')),
  };
};
scenes['model/replaceAll'] = () => {
  const re = must('(\\d+)-(\\d+)'),
    t = 'tel 03-1234 04-5678 end',
    ms = runBT(re, t).matches;
  return {
    一致: ms,
    番号: replaceAll(t, ms, '$2/$1'),
    全体: replaceAll(t, ms, '[$&]'),
    範囲外の番号: replaceAll(t, ms, '<$3>'),
    空: replaceAll(t, ms, ''),
    一致なし: replaceAll('abc', [], 'x'),
    ドルだけ: replaceAll(t, ms, '$$ $'),
    空の一致: replaceAll('ab', runBT(must('x*'), 'ab').matches, '-'),
    グループが使われない: replaceAll('b', runBT(must('(a)?b'), 'b').matches, '[$1]'),
  };
};
scenes['model/コマの全文'] = () => str(runBT(must('ab|a'), 'ab').fr.map(frameLine).join('/'));

export default scenes;
