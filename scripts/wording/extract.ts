/**
 * ファイルから日本語の文字列を、画面の文字列・文書・コメントに分けて抜き出す。scripts/wording.ts が使う。
 *
 * - .astro: Astro 自身のコンパイラで構文木にする。本文・属性・式の中の文字列が画面の文字列になる
 * - .ts: TypeScript の構文木から文字列を取り、残りからコメントを取る。シェーダの文字列の中のコメントもコメントに数える
 * - .css・.glsl: コメントだけ
 * - .md: 全文
 */
import { createRequire } from 'node:module';
import ts from 'typescript';

/** vitest は typescript の既定の書き出しを Proxy で包み、参照が 1 回ごとに遅いので、先に取り出しておく */
const { createSourceFile, forEachChild, ScriptTarget, SyntaxKind } = ts;

/** ui: 画面の文字列、doc: 文書、com: コメント */
export type Kind = 'ui' | 'doc' | 'com';

/** 元のファイルの範囲。語の検査に使う */
export interface Span {
  kind: Kind;
  start: number;
  end: number;
}

/** ひと続きの文言。文の検査と書き出しに使う。text はタグや記法を除いた文字列 */
export interface Text {
  kind: 'ui' | 'doc';
  start: number;
  end: number;
  text: string;
}

export interface Extract {
  spans: Span[];
  texts: Text[];
  /** .astro の本文で使う部品の名前と位置。書き出しで、部品の文言を使う所に挟む */
  uses?: { name: string; start: number }[];
}

export const JA = /[ぁ-んァ-ヶ一-龠]/;
const EMPTY: Extract = { spans: [], texts: [] };

/** 調べるファイルの種類 */
export const TARGET = /\.(ts|mts|mjs|astro|css|glsl|md)$/;

export function extract(path: string, src: string): Extract {
  if (!JA.test(src)) return EMPTY;
  /* 画面に出るのは src/ の文字列だけ。scripts/ と test/ はコメントだけを調べる */
  const ui = path.startsWith('src/');
  if (path.endsWith('.md')) return markdown(src);
  if (path.endsWith('.astro')) return astro(src);
  if (/\.(css|glsl)$/.test(path)) return { spans: comments(src, path.endsWith('.glsl')), texts: [] };
  return script(src, ui, path === 'src/data/tools.ts');
}

/** src の at から後ろのコメント。line は // のコメントも数えるか */
function comments(src: string, line: boolean, at = 0): Span[] {
  const re = line ? /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*/g : /\/\*[\s\S]*?(?:\*\/|$)/g;
  const out: Span[] = [];
  for (const m of src.matchAll(re))
    if (JA.test(m[0])) out.push({ kind: 'com', start: at + m.index, end: at + m.index + m[0].length });
  return out;
}

/** 文字列の中身。シェーダのように複数行のコードなら、中のコメントをコメントに分ける */
function stringSpans(src: string, start: number, end: number): Span[] {
  const s = src.slice(start, end);
  if (!JA.test(s)) return [];
  if (!(s.includes('\n') && s.includes(';'))) return [{ kind: 'ui', start, end }];
  const com = comments(s, true, start);
  const out: Span[] = [];
  let at = start;
  for (const c of [...com, { start: end, end }]) {
    if (JA.test(src.slice(at, c.start))) out.push({ kind: 'ui', start: at, end: c.start });
    at = c.end;
  }
  return [...out, ...com];
}

/** 式の埋め込みとタグを除いた、読むための文字列 */
const plain = (s: string): string =>
  s
    .replace(/<[/!a-zA-Z][^<>]*>/g, '')
    .replace(/\\n|\s*\n\s*/g, ' ')
    .replace(/\\(.)/g, '$1')
    .trim();

function script(src: string, ui: boolean, isTools: boolean): Extract {
  const sf = createSourceFile('a.ts', src, ScriptTarget.Latest, false);
  const spans: Span[] = [],
    texts: Text[] = [],
    /** コメントを探すときに飛ばす範囲（文字列と正規表現） */
    skip: [number, number][] = [];
  const text = (start: number, end: number, raw: string): void => {
    const t = plain(raw);
    if (JA.test(t)) texts.push({ kind: 'ui', start, end, text: t });
  };
  const add = (start: number, end: number): void => {
    if (ui) spans.push(...stringSpans(src, start, end));
    /* ` と } と ${ は 1〜2 字なので、外側まで飛ばしてよい */
    skip.push([start - 1, end + 1]);
  };
  const visit = (n: ts.Node): void => {
    switch (n.kind) {
      case SyntaxKind.StringLiteral:
      case SyntaxKind.NoSubstitutionTemplateLiteral: {
        const start = tokenStart(src, n.pos) + 1,
          end = n.end - 1;
        add(start, end);
        if (ui && spans.at(-1)?.kind === 'ui' && (spans.at(-1)?.start ?? -1) >= start)
          text(start, end, src.slice(start, end));
        return;
      }
      case SyntaxKind.RegularExpressionLiteral:
        skip.push([tokenStart(src, n.pos), n.end]);
        return;
      case SyntaxKind.TemplateExpression: {
        const t = n as ts.TemplateExpression;
        const head = tokenStart(src, t.head.pos) + 1;
        let shown = src.slice(head, t.head.end - 2);
        add(head, t.head.end - 2);
        for (const s of t.templateSpans) {
          visit(s.expression);
          const from = tokenStart(src, s.literal.pos) + 1,
            to = s.literal.end - (s.literal.kind === SyntaxKind.TemplateTail ? 1 : 2);
          add(from, to);
          shown += `{…}${src.slice(from, to)}`;
        }
        if (ui && !(shown.includes('\n') && shown.includes(';'))) text(head, t.end - 1, shown);
        return;
      }
      case SyntaxKind.PropertyAssignment: {
        /* ツールの一覧の k は検索語で、画面に出ない。探す人が打つ語を残すため調べない */
        const p = n as ts.PropertyAssignment;
        if (isTools && p.name.kind === SyntaxKind.Identifier && (p.name as ts.Identifier).text === 'k') {
          skip.push([p.initializer.pos, p.initializer.end]);
          return;
        }
      }
    }
    forEachChild(n, visit);
  };
  visit(sf);
  skip.sort((a, b) => a[0] - b[0]);
  let at = 0,
    code = '';
  for (const [a, b] of skip) {
    if (b <= at) continue;
    const from = Math.max(a, at);
    code += src.slice(at, from) + ' '.repeat(b - from);
    at = b;
  }
  spans.push(...comments(code + src.slice(at), true));
  return { spans, texts };
}

/** pos から、空白とコメントを飛ばした最初の字の位置 */
function tokenStart(src: string, pos: number): number {
  const re = /(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*)*/y;
  re.lastIndex = pos;
  re.exec(src);
  return re.lastIndex;
}

/** Astro のコンパイラの構文木の節のうち、ここで使う項目 */
interface Node {
  type: string;
  start: number;
  end: number;
  value?: unknown;
  children?: Node[];
  openingElement?: { name: { name?: string }; attributes: Node[] };
  name?: { name?: string };
  quasis?: Node[];
  expressions?: Node[];
  expression?: Node;
}

/** ビルドと同じバージョンで読むため、astro の依存から解決する */
const fromAstro = createRequire(createRequire(import.meta.url).resolve('astro/package.json'));
let parser: ((src: string) => { ast: Node & { comments: Node[] } }) | undefined;

/** 文の途中に入る要素。中の文字を前後とつなげて 1 つの文言にする */
const INLINE = new Set([
  'a',
  'b',
  'i',
  'em',
  'strong',
  'small',
  'span',
  'sub',
  'sup',
  'code',
  'kbd',
  'q',
  'br',
  'math',
]);

function astro(src: string): Extract {
  parser ??= (fromAstro('@astrojs/compiler-rs') as { parse: NonNullable<typeof parser> }).parse;
  const { ast } = parser(src);
  const spans: Span[] = [],
    texts: Text[] = [],
    uses: { name: string; start: number }[] = [];
  const put = (start: number, end: number, t: string): void => {
    const s = plain(t).replace(/\s+/g, ' ');
    if (JA.test(s.replaceAll('〔式〕', ''))) texts.push({ kind: 'ui', start, end, text: s });
  };
  /** 本文の流れ。文の途中の要素をまたいで 1 つにつなぐ */
  let flow = '',
    flowAt = -1,
    flowEnd = -1;
  const flush = (): void => {
    if (flowAt >= 0) put(flowAt, flowEnd, flow);
    flow = '';
    flowAt = -1;
  };
  /** 途中の文言をいったん外し、body の中の文言を別に書き出す */
  const apart = (body: () => void): void => {
    const [f, at] = [flow, flowAt];
    flow = '';
    flowAt = -1;
    body();
    flush();
    flow = f;
    flowAt = at;
  };
  const visit = (n: Node): void => {
    switch (n.type) {
      case 'AstroComment':
        if (JA.test(src.slice(n.start, n.end))) spans.push({ kind: 'com', start: n.start, end: n.end });
        return;
      case 'Literal':
        if (typeof n.value === 'string' && JA.test(n.value)) {
          spans.push(...stringSpans(src, n.start + 1, n.end - 1));
          put(n.start + 1, n.end - 1, src.slice(n.start + 1, n.end - 1));
        }
        return;
      case 'TemplateLiteral': {
        const raws = (n.quasis ?? []).map((q) => (q.value as { raw: string }).raw);
        for (const [i, q] of (n.quasis ?? []).entries()) {
          /* 節の範囲は ` や ${ を含む */
          const start = src.indexOf(raws[i], q.start);
          spans.push(...stringSpans(src, start, start + raws[i].length));
        }
        put(n.start + 1, n.end - 1, raws.join('{…}'));
        for (const e of n.expressions ?? []) visit(e);
        return;
      }
      case 'JSXText': {
        const raw = src.slice(n.start, n.end);
        if (JA.test(raw)) spans.push({ kind: 'ui', start: n.start, end: n.end });
        if (flowAt < 0 && raw.trim()) flowAt = n.start + raw.search(/\S/);
        if (raw.trim()) flowEnd = n.start + raw.trimEnd().length;
        flow += raw;
        return;
      }
      case 'JSXExpressionContainer': {
        /* 式の値は {…} と書き、式の中の文字列は別の文言にする */
        apart(() => each(n));
        if (flow.trim() && n.expression?.type !== 'JSXEmptyExpression') flow += '{…}';
        return;
      }
      case 'JSXElement': {
        const el = n.openingElement,
          name = el?.name.name ?? '';
        if (name === 'style') {
          for (const c of n.children ?? []) spans.push(...comments(src.slice(c.start, c.end), false, c.start));
          return;
        }
        const inline = INLINE.has(name),
          component = /^[A-Z]/.test(name);
        if (component) uses.push({ name, start: n.start });
        if (!inline && !component) flush();
        apart(() => {
          for (const a of el?.attributes ?? []) visit(a);
        });
        if (name === 'math') {
          /* 式の中の日本語（添え字など）は別の文言にする */
          apart(() => {
            for (const c of n.children ?? []) visit(c);
          });
          flow += '〔式〕';
          if (flowAt < 0) flowAt = n.start;
          flowEnd = n.end;
          return;
        }
        for (const c of n.children ?? []) visit(c);
        if (!inline && n.children?.length) flush();
        return;
      }
    }
    each(n);
  };
  const each = (n: Node): void => {
    for (const v of Object.values(n)) {
      if (Array.isArray(v)) {
        for (const c of v) if (c && typeof c === 'object') visit(c as Node);
      } else if (v && typeof v === 'object') visit(v as Node);
    }
  };
  const { comments: coms, ...body } = ast;
  each(body as Node);
  flush();
  for (const c of coms) if (JA.test(src.slice(c.start, c.end))) spans.push({ kind: 'com', start: c.start, end: c.end });
  texts.sort((a, b) => a.start - b.start);
  return { spans, texts, uses };
}

function markdown(src: string): Extract {
  const spans: Span[] = [],
    texts: Text[] = [];
  let at = 0;
  for (const l of src.split('\n')) {
    if (JA.test(l)) {
      spans.push({ kind: 'doc', start: at, end: at + l.length });
      /* 表はセルごとに分け、行頭の記号・リンク・コードの記号を外す */
      let cell = at;
      for (const c of l.trimStart().startsWith('|') ? l.split('|') : [l]) {
        const t = c
          .replace(/^\s*(?:#+|[-*]|\d+\.)\s+/, '')
          .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
          .replaceAll('`', '')
          .trim();
        if (JA.test(t)) texts.push({ kind: 'doc', start: cell, end: cell + c.length, text: t });
        cell += c.length + 1;
      }
    }
    at += l.length + 1;
  }
  return { spans, texts };
}
