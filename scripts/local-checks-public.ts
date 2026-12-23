/**
 * public/ の素材を、使うページに対応づける。範囲の計算（scripts/local-checks-scope.ts）が使う。
 * 決まりは DEVELOPMENT.md の「ローカルの検査の記録」の「public/ の素材」
 *
 * - public/ の素材は import せず URL の文字列で読むので、コードの中の文字列からフォルダの名前を拾う
 *   - 'moon/color8.jpg'・`${BASE}jupiter/${file}.webp`・'photos/halo/' のように、フォルダの名前のすぐ後に / が続くもの
 *   - import の指定・コメント・リンク（<a href>）の中は見ない
 * - 拾うのはフォルダまで。同じフォルダのどのファイルを読むかは見分けない
 * - フォルダの名前が文字列に出ない読み方（`${BASE}${dir}/a.png`）は、どのフォルダも指しうるとみなす（any）
 */
import ts from 'typescript';

export const PUBLIC_DIR = 'public/';

/** ほかの public/ の素材を読むことのあるファイル。中は見ないので、どのフォルダにあっても全ページに効くとみなす */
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
/** フォルダの名前で始まる道筋。名前の前は、文字列の頭か、名前に使わない文字 */
const dirRe = (tops: readonly string[]): RegExp =>
  new RegExp(`(?<![\\w.-])(?:${tops.map(esc).join('|')})/(?:[\\w.@~-]+/)*`, 'g');

/** リンクの行き先。ページの id とフォルダの名前が同じことが多いので外す */
const LINK = /(<a\b[^>]*?\bhref=)(?:"[^"]*"|'[^']*'|\{`[^`]*`\})/g;
/** サイトの base を持つ名前 */
const BASE_NAME = /^base(_?url)?$/i;
/** サイトの base（/tools/）で終わる文字列。リポジトリの src/tools/ は除く */
const BASE_TEXT = /(?<!\bsrc)\/tools\/$/;
/** public で終わる文字列（join(process.cwd(), 'public', dir) や `public/${dir}/a.png`） */
const PUBLIC_TEXT = /(^|\/)public\/?$/;
/** 構文を読むまでもなく、public/ を指さないとわかるファイルを外す */
const MAYBE_UNKNOWN = /\bbase(_?url)?\b|\/tools\/|\bpublic\b/i;

/** テンプレート文字列と + のつなぎを、文字列（string）と式（ts.Expression）の並びにする */
function partsOf(n: ts.Expression): (string | ts.Expression)[] {
  if (ts.isStringLiteralLike(n)) return [n.text];
  if (ts.isTemplateExpression(n))
    return [n.head.text, ...n.templateSpans.flatMap((s) => [...partsOf(s.expression), s.literal.text])];
  if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken)
    return [...partsOf(n.left), ...partsOf(n.right)];
  if (ts.isParenthesizedExpression(n)) return partsOf(n.expression);
  return [n];
}

/** base のすぐ後が式で、その後に / と続きがあるか（`${BASE}${dir}/a.png`）。/ で終わるもの（`${BASE}${id}/`）はページへのリンク */
function unknownDir(n: ts.Expression, bases: ReadonlySet<string>): boolean {
  const parts = partsOf(n).filter((p) => p !== '');
  return parts.some((p, i) => {
    const isBase =
      typeof p === 'string'
        ? BASE_TEXT.test(p)
        : (ts.isIdentifier(p) && (BASE_NAME.test(p.text) || bases.has(p.text))) ||
          (ts.isPropertyAccessExpression(p) && BASE_NAME.test(p.name.text));
    const [dir, rest] = [parts[i + 1], parts[i + 2]];
    if (!isBase || dir === undefined || typeof dir === 'string') return false;
    return typeof rest === 'string' && rest.startsWith('/') && (rest !== '/' || parts.length > i + 3);
  });
}

/** bases は、BASE_URL を入れた変数の名前。見つけたものを足す */
function tsRefs(code: string, re: RegExp, out: PublicRefs, bases = new Set<string>()): void {
  const visit = (n: ts.Node): void => {
    // import の指定（../moon/model など）は import としてたどる
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isImportTypeNode(n)) return;
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      textRefs(n.text, re, out);
      if (PUBLIC_TEXT.test(n.text)) out.any = true;
    }
    if ((ts.isTemplateExpression(n) || ts.isBinaryExpression(n)) && unknownDir(n, bases)) out.any = true;
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) return;
    ts.forEachChild(n, visit);
  };
  const names = (n: ts.Node): void => {
    if (
      ts.isVariableDeclaration(n) &&
      ts.isIdentifier(n.name) &&
      n.initializer &&
      ts.isPropertyAccessExpression(n.initializer) &&
      n.initializer.name.text === 'BASE_URL'
    )
      bases.add(n.name.text);
    ts.forEachChild(n, names);
  };
  const sf = ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  names(sf);
  visit(sf);
}

function textRefs(text: string, re: RegExp, out: PublicRefs): void {
  for (const m of text.replace(LINK, '$1').matchAll(re)) out.dirs.add(m[0]);
}

function astroRefs(text: string, re: RegExp, out: PublicRefs): void {
  const [whole = '', front = ''] = text.match(/^---\r?\n([\s\S]*?)\r?\n---/) ?? [];
  const bases = new Set<string>();
  tsRefs(front, re, out, bases);
  const rest = text
    .slice(whole.length)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/g, (w, code: string) => {
      tsRefs(code, re, out);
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
  if (text.search(re) < 0 && !MAYBE_UNKNOWN.test(text)) return out;
  if (path.endsWith('.astro')) astroRefs(text, re, out);
  else if (path.endsWith('.css')) textRefs(text.replace(/\/\*[\s\S]*?\*\//g, ''), re, out);
  else if (/\.(ts|mts|js|mjs)$/.test(path)) tsRefs(text, re, out);
  else textRefs(text, re, out);
  return out;
}
