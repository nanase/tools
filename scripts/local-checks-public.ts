/**
 * public/ の素材を、使うページに対応づける。範囲の計算（scripts/local-checks-scope.ts）が使う。
 * 決まりは DEVELOPMENT.md の「ローカルの検査の記録」の「public/ の素材」
 *
 * - public/ の素材は import せず URL の文字列で読むので、コードの中の文字列からフォルダの名前を拾う
 *   - 'moon/color8.jpg'・`${BASE}jupiter/${file}.webp`・'photos/halo/' のように、フォルダの名前のすぐ後に / が続くもの
 *   - フォルダの名前だけを入れた変数（const DIR = 'moon'）も拾う
 *   - import の指定・コメント・リンク（<a href>）の中は見ない
 * - 拾うのはフォルダまで。同じフォルダのどのファイルを読むかは見分けない
 * - フォルダの名前が文字列に出ない読み方（`${BASE}${dir}/a.png`）は、どのフォルダも指しうるとみなす（any）
 * - 範囲の計算が読むのは TS・Astro・CSS だけ。JSON などのデータが素材を指していないことは、テストで確かめる
 */
import ts from 'typescript';
import { BASE, OLD_BASE } from '../src/data/redirects';

/**
 * 構文木の節ごとに呼ぶ関数。vitest は typescript の既定の書き出しを Proxy で包み、ts.～ の参照が 1 回ごとに遅いので、
 * 先に取り出しておく
 */
const {
  forEachChild,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isExportDeclaration,
  isFunctionLike,
  isIdentifier,
  isImportDeclaration,
  isImportTypeNode,
  isNewExpression,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isStringLiteralLike,
  isTemplateExpression,
  isTemplateHead,
  isTemplateMiddle,
  isTemplateTail,
  isVariableDeclaration,
  SyntaxKind,
} = ts;

export const PUBLIC_DIR = 'public/';

/** ほかの public/ の素材を読むことのあるファイル。中は見ないので、どのフォルダにあっても全ページに影響するとみなす */
export const PUBLIC_CODE = /\.(html?|css|m?js)$/i;

/** 1 つのファイルが指す public/ のフォルダ */
export interface PublicRefs {
  /** public/ から見たフォルダ。最後に / を付ける（moon/・photos/halo/）。中のフォルダも指す */
  dirs: Set<string>;
  /** どのフォルダを指すか読めない書き方があるか */
  any: boolean;
}

/** public/ の直下のフォルダの名前 */
export function publicTops(paths: readonly string[]): string[] {
  const tops = new Set<string>();
  for (const p of paths) {
    if (!p.startsWith(PUBLIC_DIR)) continue;
    const rest = p.slice(PUBLIC_DIR.length);
    if (rest.includes('/')) tops.add(rest.slice(0, rest.indexOf('/')));
  }
  return [...tops].sort();
}

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** フォルダの名前で始まるパス。名前の前は、文字列の先頭か、名前に使わない文字 */
const dirRe = (tops: readonly string[]): RegExp =>
  new RegExp(`(?<![\\w.-])(?:${tops.map(esc).join('|')})/(?:[\\w.@~-]+/)*`, 'g');

/** リンクの行き先。ページの id とフォルダの名前が同じことが多いので外す */
const LINK = /(<a\b[^>]*?\bhref=)(?:"[^"]*"|'[^']*'|\{`[^`]*`\})/g;
/** サイトの base を持つ名前 */
const BASE_NAME = /^base(_?url)?$/i;
/** 現在と旧サイトの base。リポジトリの src/tools/ は除く */
const baseText = (s: string): boolean =>
  (BASE !== '/' && s === BASE) || (s.endsWith(OLD_BASE) && !s.endsWith(`src${OLD_BASE}`));
/** public で終わる文字列（join(process.cwd(), 'public', dir) や `public/${dir}/a.png`） */
const PUBLIC_TEXT = /(^|\/)public\/?$/;
/** 構文を読むまでもなく、public/ を指さないとわかるファイルを外す */
const MAYBE_UNKNOWN = /\bbase(_?url)?\b|\bpublic\b/i;
const maybeUnknown = (text: string): boolean =>
  MAYBE_UNKNOWN.test(text) || text.includes(OLD_BASE) || (BASE === '/' && /["'`]\//.test(text));

/** テンプレート文字列と + のつなぎを、文字列（string）と式（ts.Expression）の並びにする */
function partsOf(n: ts.Expression): (string | ts.Expression)[] {
  if (isStringLiteralLike(n)) return [n.text];
  if (isTemplateExpression(n))
    return [n.head.text, ...n.templateSpans.flatMap((s) => [...partsOf(s.expression), s.literal.text])];
  if (isBinaryExpression(n) && n.operatorToken.kind === SyntaxKind.PlusToken)
    return [...partsOf(n.left), ...partsOf(n.right)];
  if (isParenthesizedExpression(n) || isNonNullExpression(n) || isAsExpression(n)) return partsOf(n.expression);
  return [n];
}

/** 式がサイトの base か。bases は base を入れた変数の名前 */
const isBase = (p: string | ts.Expression | undefined, bases: ReadonlySet<string>): boolean => {
  if (p === undefined) return false;
  if (typeof p === 'string') return baseText(p);
  const name = isIdentifier(p) ? p.text : isPropertyAccessExpression(p) ? p.name.text : null;
  return name !== null && (BASE_NAME.test(name) || bases.has(name));
};

/**
 * base の後の 1 段目の名前に式が入り、その後に / と続きがあるか（`${BASE}${dir}/a.png`・`${BASE}image-${kind}/a.png`）。
 * / で終わるもの（`${BASE}${id}/`）はページへのリンク
 */
function unknownDir(n: ts.Expression, bases: ReadonlySet<string>): boolean {
  const parts = partsOf(n).filter((p) => p !== '');
  return parts.some((p, i) => isBase(p, bases) && unknownFirst(parts.slice(i + 1)));
}

/** パスの 1 段目の名前に式が入り、その後に / と続きがあるか。先頭の / は飛ばす */
function unknownFirst(parts: readonly (string | ts.Expression)[]): boolean {
  let dynamic = false;
  for (const [i, p] of parts.entries()) {
    if (typeof p !== 'string') {
      dynamic = true;
      continue;
    }
    const text = i === 0 ? p.replace(/^\/+/, '') : p;
    // 名前に使わない文字があれば URL ではない（SVG の座標の `M0 ${base}H${x}"/>` など）
    const at = text.search(/[^\w.@~-]/);
    if (at >= 0) return dynamic && text[at] === '/' && (at < text.length - 1 || i < parts.length - 1);
  }
  return false;
}

/** 関数を含むか */
function hasFunction(n: ts.Node): boolean {
  return isFunctionLike(n) || forEachChild(n, hasFunction) === true;
}

/** 素材の URL とわかる式（fetch の引数と、.src への代入）。base が / だと、文字列だけではページへのリンクと見分けられない */
function assetUrl(n: ts.Node): ts.Expression | undefined {
  if (isCallExpression(n) && isIdentifier(n.expression) && n.expression.text === 'fetch') return n.arguments[0];
  if (isBinaryExpression(n) && n.operatorToken.kind === SyntaxKind.EqualsToken && isPropertyAccessExpression(n.left))
    return n.left.name.text === 'src' ? n.right : undefined;
  return undefined;
}

/** bases は、BASE_URL を入れた変数の名前。見つけたものを足す */
function tsRefs(code: string, re: RegExp, out: PublicRefs, bases = new Set<string>()): void {
  const visit = (n: ts.Node): void => {
    // import の指定（../moon/model など）は import としてたどる
    if (isImportDeclaration(n) || isExportDeclaration(n) || isImportTypeNode(n)) return;
    if (isStringLiteralLike(n) || isTemplateHead(n) || isTemplateMiddle(n) || isTemplateTail(n)) {
      // HTML の属性が フォルダ/ で終わるもの（`<a href="${BASE}moon/">`）は、素材ではなくページへのリンク
      textRefs(n.text, re, out, /^["']/);
      if (PUBLIC_TEXT.test(n.text)) out.any = true;
    }
    // new URL(`${dir}/a.png`, base)
    if (isNewExpression(n) && isIdentifier(n.expression) && n.expression.text === 'URL') {
      const [a, b] = n.arguments ?? [];
      if (a && b && partsOf(b).some((p) => isBase(p, bases)) && unknownFirst(partsOf(a).filter((p) => p !== '')))
        out.any = true;
    }
    const asset = assetUrl(n);
    if (BASE === '/' && asset) {
      const parts = partsOf(asset).filter((p) => p !== '');
      if (parts[0] === BASE && unknownFirst(parts.slice(1))) out.any = true;
    }
    if ((isTemplateExpression(n) || isBinaryExpression(n)) && unknownDir(n, bases)) out.any = true;
    if (isCallExpression(n) && n.expression.kind === SyntaxKind.ImportKeyword) return;
    forEachChild(n, visit);
  };
  const names = (n: ts.Node): void => {
    if ((isVariableDeclaration(n) || isPropertyDeclaration(n) || isPropertyAssignment(n)) && n.initializer) {
      // BASE_URL.replace(…) のように加工したものも base とみなす。関数の中で使うだけのものは除く
      if (isIdentifier(n.name) && !hasFunction(n.initializer) && /\bBASE_URL\b/.test(n.initializer.getText(sf)))
        bases.add(n.name.text);
      // const DIR = 'moon'; `${DIR}/a.png` のように、フォルダの名前だけを変数に入れたもの
      if (isVariableDeclaration(n) && isStringLiteralLike(n.initializer) && !n.initializer.text.includes('.'))
        textRefs(`${n.initializer.text}/`, re, out);
    }
    forEachChild(n, names);
  };
  const sf = ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  names(sf);
  visit(sf);
}

/** skip は、フォルダの後に続いていたら拾わない文字 */
function textRefs(text: string, re: RegExp, out: PublicRefs, skip?: RegExp): void {
  const t = text.replace(LINK, '$1');
  for (const m of t.matchAll(re)) if (!skip?.test(t.slice(m.index + m[0].length))) out.dirs.add(m[0]);
}

function astroRefs(text: string, re: RegExp, out: PublicRefs): void {
  const [whole = '', front = ''] = text.match(/^---\r?\n([\s\S]*?)\r?\n---/) ?? [];
  const bases = new Set<string>();
  tsRefs(front, re, out, bases);
  const rest = text
    .slice(whole.length)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/g, (w, code: string) => {
      // <script define:vars={{ root }}> はフロントマターの変数を読む
      tsRefs(code, re, out, bases);
      return w.slice(0, w.indexOf('>') + 1);
    });
  textRefs(rest, re, out);
  // 式の中の、フォルダの名前が出ない読み方
  for (const m of rest.matchAll(/`(?:[^`\\]|\\[\s\S])*`|=\{([^{}`]*)\}/g)) tsRefs(m[1] ?? m[0], re, out, bases);
}

/** ファイルの中の文字列が指す public/ のフォルダ。tops は publicTops */
export function publicRefs(path: string, text: string, tops: readonly string[]): PublicRefs {
  const out: PublicRefs = { dirs: new Set(), any: false };
  if (!tops.length) return out;
  const re = dirRe(tops);
  if (!tops.some((t) => text.includes(t)) && !maybeUnknown(text)) return out;
  if (path.endsWith('.astro')) astroRefs(text, re, out);
  else if (path.endsWith('.css')) textRefs(text.replace(/\/\*[\s\S]*?\*\//g, ''), re, out);
  else if (/\.(ts|mts|js|mjs)$/.test(path)) tsRefs(text, re, out);
  else textRefs(text, re, out);
  return out;
}
