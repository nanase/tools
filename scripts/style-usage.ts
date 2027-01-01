/**
 * scripts/style.ts が集めた CSS の規則の使われ方から、どのページでも使われなかった規則の一覧を作る。
 * 「使われた」は、ある要素に一致したこと（CDP の CSS.startRuleUsageTracking）。:hover など操作の状態の規則や、
 * 操作で付くクラスの規則は、開いただけでは一致しないので、一覧のうち見分けられるものは分けて並べる
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { BASE } from '../src/data/site-url';

/**
 * 集めた使われ方。キーは CSS の置き場所（dist のパスか、ページの中の style）。
 * CDP は使われた規則だけを返すので、used は使われた規則の先頭の位置。使われなかった規則は、text から数え上げて引く
 */
export interface Usage {
  sheets: Map<string, { text: string; used: Set<number> }>;
}

/** 中の規則を数える @ 規則。それ以外の @ 規則（@keyframes・@font-face など）の中は、スタイルの規則として数えない */
const GROUP = /^@(media|supports|layer|container|scope|document)\b/;

/**
 * CSS の文字列から、スタイルの規則（セレクタ { … }）の先頭と終わりの位置を数え上げる。
 * 先頭は CDP の RuleUsage の startOffset、終わりは endOffset（閉じる括弧の次）に合わせる
 */
export function scanRules(text: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [],
    stack: { kind: 'group' | 'rule' | 'other'; start: number }[] = [];
  let begin = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (ch === '/' && text[i + 1] === '*') {
      const e = text.indexOf('*/', i + 2);
      if (e < 0) break;
      i = e + 1;
      continue;
    }
    if (/\s/.test(ch)) continue;
    if (begin < 0) begin = i;
    if (ch === '"' || ch === "'") {
      for (i++; i < text.length && text[i] !== ch; i++) if (text[i] === '\\') i++;
    } else if (ch === '{') {
      const top = stack.at(-1)?.kind ?? 'group',
        prelude = text.slice(begin, i).trim();
      if (top !== 'group') stack.push({ kind: 'other', start: begin });
      else if (prelude.startsWith('@')) stack.push({ kind: GROUP.test(prelude) ? 'group' : 'other', start: begin });
      else stack.push({ kind: 'rule', start: begin });
      begin = -1;
    } else if (ch === '}') {
      const r = stack.pop();
      if (r?.kind === 'rule') out.push({ start: r.start, end: i + 1 });
      begin = -1;
    } else if (ch === ';') begin = -1;
  }
  return out;
}

/** 括弧の外の「,」でセレクタを分ける */
function splitList(selector: string): string[] {
  const out: string[] = [];
  let depth = 0,
    from = 0;
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (ch === ',' && depth === 0) {
      out.push(selector.slice(from, i));
      from = i + 1;
    }
  }
  out.push(selector.slice(from));
  return out;
}

/** 開いただけでは一致しない、操作の状態や属性の規則 */
const STATE =
  /:(hover|focus|focus-visible|focus-within|active|checked|disabled|enabled|invalid|valid|target|visited|placeholder-shown|read-only|indeterminate|fullscreen|popover-open)\b|::(placeholder|selection|backdrop|file-selector-button|marker|first-line|first-letter|-webkit-[\w-]+|-moz-[\w-]+)|:-webkit-[\w-]+|\[(open|hidden|aria-[\w-]+|data-[\w-]+)/;

/** 規則の先頭の位置ごとに、囲んでいる @ 規則（@media など）の先頭部分を返す */
function enclosing(text: string, offsets: number[]): Map<number, string[]> {
  const want = new Set(offsets),
    out = new Map<number, string[]>(),
    stack: string[] = [];
  let boundary = 0;
  for (let i = 0; i < text.length; i++) {
    if (want.has(i))
      out.set(
        i,
        stack.filter((s) => s.startsWith('@')),
      );
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2);
      if (i < 0) break;
      i++;
    } else if (ch === '"' || ch === "'") {
      for (i++; i < text.length && text[i] !== ch; i++) if (text[i] === '\\') i++;
    } else if (ch === '{') {
      stack.push(text.slice(boundary, i).trim());
      boundary = i + 1;
    } else if (ch === '}') {
      stack.pop();
      boundary = i + 1;
    } else if (ch === ';') boundary = i + 1;
  }
  return out;
}

/** src の下のファイルを返す（相対の道筋と中身） */
export function readSrc(root: string): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  for (const rel of readdirSync(root, { recursive: true }) as string[]) {
    const f = `${root}/${rel}`.replaceAll('\\', '/');
    if (!/\.(css|astro|ts|js|html|md)$/.test(rel) || !statSync(f).isFile()) continue;
    out.push({ path: `src/${rel.replaceAll('\\', '/')}`, text: readFileSync(f, 'utf8') });
  }
  return out;
}

/** どのページでも使われなかった規則の一覧。files は src の下のファイル（readSrc） */
export function unusedReport(
  u: Usage,
  files: { path: string; text: string }[],
  partial = false,
): { text: string; count: number; lost: number } {
  const css = files.filter((f) => f.path.endsWith('.css'));
  const code = files
    .filter((f) => !f.path.endsWith('.css'))
    .map((f) => f.text)
    .join('\n');
  const fromSrc = (token: string) =>
    css
      .filter((f) => f.text.includes(token))
      .slice(0, 2)
      .map((f) => f.path);
  const groups: Record<'state' | 'absent' | 'dynamic' | 'present', string[]> = {
    state: [],
    absent: [],
    dynamic: [],
    present: [],
  };
  /** 名前の接頭辞（k-header なら k-）が、文字列の組み立ての先頭部分としてソースにある */
  const built = (token: string) => {
    const head = token
      .slice(1)
      .replace(/[^-]*$/, '')
      .replace(/\d+$/, '');
    return head.length > 1 && ['${', "'", '"', '`'].some((q) => code.includes(head + q));
  };
  let rules = 0,
    lost = 0;
  for (const [key, sheet] of [...u.sheets].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const all = scanRules(sheet.text);
    rules += all.length;
    const starts = new Set(all.map((r) => r.start));
    /* CDP は @media など @ 規則も使われた規則として返す（位置は条件の先頭）。数えるのはスタイルの規則だけ */
    const atRule = (o: number) => /@[a-z-]+\s*$/i.test(sheet.text.slice(Math.max(0, o - 24), o));
    lost += [...sheet.used].filter((o) => !starts.has(o) && !atRule(o)).length;
    const unused = all.filter((r) => !sheet.used.has(r.start));
    if (!unused.length) continue;
    const at = enclosing(
      sheet.text,
      unused.map((r) => r.start),
    );
    const name = key.replace(/[.-][A-Za-z0-9_-]{8}\.css$/, '.[ハッシュ].css').slice(BASE.length);
    for (const r of unused.sort((a, b) => a.start - b.start)) {
      const body = sheet.text.slice(r.start, r.end);
      const selector = body.slice(0, Math.max(0, body.indexOf('{'))).trim();
      const tokensOf = (s: string) =>
        [...s.replace(/:not\([^)]*\)/g, '').matchAll(/[.#]([A-Za-z_][\w-]*)/g)].map((m) => m[0]);
      const tokens = tokensOf(selector);
      /* 「,」で並べたセレクタは、どれも名前がソースにない部分を含むときだけ、ソースにない規則とみなす */
      const parts = splitList(selector).map((s) => tokensOf(s).filter((x) => !code.includes(x.slice(1))));
      const absent = parts.every((p) => p.length) ? parts.flat() : [];
      const where = (at.get(r.start) ?? []).join(' ');
      const found = [...new Set(tokens.flatMap(fromSrc))].slice(0, 2).join(', ');
      const line = `${name}  ${where ? `${where}  ` : ''}${selector.length > 160 ? `${selector.slice(0, 160)}…` : selector}${found ? `  ← ${found}` : ''}${absent.length ? `  [ソースに ${absent.join(' ')} なし]` : ''}`;
      const kind = STATE.test(selector)
        ? 'state'
        : !absent.length
          ? 'present'
          : absent.every(built)
            ? 'dynamic'
            : 'absent';
      groups[kind].push(line);
    }
  }
  const count = groups.state.length + groups.absent.length + groups.dynamic.length + groups.present.length;
  const sect = (title: string, lines: string[]) =>
    `## ${title}（${lines.length} 件）\n${lines.join('\n') || '(なし)'}\n`;
  const text = [
    `# どのページでも使われなかった CSS の規則（${count} 件、全 ${rules} 規則）`,
    partial
      ? '指定したページだけを 6 つの組み合わせ（幅 2 × 配色 3）で開き、1 度も要素に一致しなかった規則。記録していないページで使う規則も載る。'
      : '全ページを 6 つの組み合わせ（幅 2 × 配色 3）で開き、1 度も要素に一致しなかった規則。',
    '操作を加えないので、:hover などの状態や、操作で付く名前の規則は載る。名前は src の .astro・.ts・.js・.html・.md に現れるかで確かめる。',
    ...(lost
      ? [
          `参考: CDP が返した使用の範囲のうち ${lost} 件は、規則の先頭に当たらないので数えていない（規則の途中を指す範囲で、この一覧には影響しない）`,
        ]
      : []),
    '',
    sect('名前がソースにない（消せる可能性が高い）', groups.absent),
    sect(
      '名前の頭が、文字列の組み立てとしてソースにある（k-header なら k-。動的に作る名前かもしれない）',
      groups.dynamic,
    ),
    sect('名前はソースにある（操作で現れる規則かもしれない。要確認）', groups.present),
    sect('操作の状態や属性の規則（開いただけでは一致しない）', groups.state),
  ].join('\n');
  return { text, count, lost };
}
