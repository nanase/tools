/** 語と読点の検査の本体。ファイルの中身を受け取り、見つけたものを返す。scripts/wording.ts とテストが使う */
import { ALLOW, type Allow } from './allow';
import { extract, type Text } from './extract';
import { commaNote, type Finding, type Rule, WORDING } from './rules';

/** 調べる範囲。省くとファイルの全体 */
export interface Range {
  from: number;
  to: number;
}

export interface CheckOptions {
  /** エラーだけを探す。注意を探さない分だけ速い */
  errorsOnly?: boolean;
  /** 当たった例外を集める */
  used?: Set<Allow>;
}

/** 言葉の選び方の文書は、表に避ける語が並ぶので、表の行を空にして調べる */
const source = (path: string, src: string): string =>
  path === WORDING ? src.replace(/^\|.*$/gm, (l) => ' '.repeat(l.length)) : src;

/** 位置から行の番号と行の文字列を引く */
function liner(src: string): (at: number) => { line: number; text: string } {
  const starts = [0];
  for (let i = src.indexOf('\n'); i >= 0; i = src.indexOf('\n', i + 1)) starts.push(i + 1);
  return (at) => {
    let lo = 0,
      hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= at) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, text: src.slice(starts[lo], (starts[lo + 1] ?? src.length + 1) - 1) };
  };
}

const allowed = (path: string, word: string, line: string): Allow | undefined =>
  ALLOW.find(
    (a) =>
      a.word === word &&
      (a.path.endsWith('/') ? path.startsWith(a.path) : path === a.path) &&
      (a.text === undefined || line.includes(a.text)),
  );

export function checkFile(path: string, raw: string, rules: Rule[], opt: CheckOptions = {}): Finding[] {
  const src = source(path, raw);
  const live = rules.filter((r) => !(opt.errorsOnly && r.level === 'note') && src.search(r.re) >= 0);
  /* 語が 1 つもなければ、構文木を作らずに済ませる */
  if (!live.length && opt.errorsOnly) return [];
  const { spans, texts } = extract(path, src),
    at = liner(src),
    out: Finding[] = [];
  for (const { kind, start, end } of spans) {
    const s = src.slice(start, end),
      /** エラーの語の範囲。同じ所を注意で重ねて出さない */
      taken: [number, number][] = [];
    for (const level of ['error', 'note'] as const)
      for (const r of live) {
        if (r.level !== level) continue;
        for (const m of s.matchAll(r.re)) {
          const [a, b] = [m.index, m.index + m[0].length];
          if (level === 'note' && taken.some(([c, d]) => a < d && c < b)) continue;
          const { line, text } = at(start + a),
            ok = allowed(path, r.word, text);
          if (level === 'error') taken.push([a, b]);
          if (ok) opt.used?.add(ok);
          else out.push({ level, kind, path, line, to: line, found: m[0], use: r.use, word: r.word });
        }
      }
  }
  if (!opt.errorsOnly)
    for (const t of texts) {
      let from = t.start;
      for (const s of sentences(t)) {
        /* 文の初めの数文字で元の位置を探す。タグや式をはさんで見つからなければ、文言の全体の行にする */
        const p = src.indexOf(s.slice(0, 6), from),
          found = p >= 0 && p < t.end;
        if (found) from = p;
        const use = commaNote(s);
        if (!use) continue;
        const line = at(from).line,
          to = at(Math.min(t.end, found ? from + s.length : t.end)).line;
        out.push({ level: 'note', kind: t.kind, path, line, to, found: s, use, word: '読点' });
      }
    }
  return out.sort((a, b) => a.line - b.line);
}

/** 文言を文に分ける */
const sentences = (t: Text): string[] =>
  t.text
    .split('。')
    .map((s) => s.trim())
    .filter(Boolean);
