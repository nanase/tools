/**
 * local-checks の範囲（どのページを、どの幅で調べるか）と、ページごとのハッシュを決める。
 * ローカルの bun run local-checks と、CI の照合（.github/workflows/local-checks.yml）が同じ関数を使う。
 * 使い方と決まりは DEVELOPMENT.md の「ローカルの検査の記録」
 *
 * - ページごとに、描画に関わるファイルを集める
 *   - ページの .astro から import をたどったファイル（TS・Astro・CSS・?url の素材・Worker・import.meta.glob）
 *   - src/tools/<ページ>/ の中で、どのページからもたどれないファイル（ビルドが fs で読むデータなど）
 *     下の階層のページ（piano/versions）は、上のページ（piano）のフォルダに部品を置くので、そのフォルダのものを入れる
 *   - 全ページに影響するファイル（GLOBAL_FILES・ビルドの設定とレイアウト崩れの検査の道具からたどったもの・
 *     src/ の中で、どのページからもたどれず、ページのフォルダにもないファイル）
 *   - public/ のフォルダの素材。上のファイルの中の文字列が指すフォルダを、そのページに入れる（scripts/local-checks-public.ts）。
 *     どのページも指さないフォルダと、public/ の直下のファイルは、全ページに影響するファイルに入れる
 *   - 共有の画像（public/og.png・public/og/）は meta と共有のメニューから指すだけなので、どのページにも入れない。
 *     メニューは開くまで画像を読まず、画像の寸法は属性で決まるので、絵が変わっても配置は変わらない
 *   - 部品の見本（src/gallery/）と、見本からだけたどれるファイルは、どのページにも入れない（見本は崩れの検査で開かない）
 * - ページのハッシュは、そのファイルの道筋と中身から作る。中身はふつう git の blob の id。
 *   package.json とレイアウト崩れの検査の許可リストだけは、ページに影響する部分に絞ってから数える（fingerprint）
 *   - ツールの一覧と図柄の索引も、ページに影響する部分（読む部品ごとの値・出すカードの図柄）に絞る（scripts/local-checks-facets.ts）。
 *     図柄の索引と図柄の表から図柄のファイルへ進む辺も、出すカードの図柄のキーだけをたどる
 * - ハッシュはページごとに 2 つ。本文（崩れの検査の 既定・a・b）と、メニュー（同じく メニュー）
 *   - 本文は、上の描画に関わるファイルのうち、メニューの表示にだけ使うもの（MENU_ROOTS からだけたどれるもの）を除いたもの
 *   - メニューは、本文のハッシュと、MENU_ROOTS と MENU_PARTS からたどったファイル。メニューは本文と同じ HTML の中にあるので、本文に影響するものはメニューにも影響する
 * - 範囲は、main から分かれた点とブランチの先とで、ハッシュの違うページと単位（本文・メニュー）
 *   - 文書だけの変更・どのページからもたどれない .md の変更ではハッシュが変わらない
 *   - main を取り込んでも、範囲のページに影響するファイルが変わらなければハッシュは変わらない
 *   - メニューだけが違うページは、代表のページ（menuPages）だけを範囲に入れる
 * - @media の幅の境目（min-width・max-width）を足し引きしたファイルがあれば、それを読むページに境目の前後の幅を足す
 *
 * git の木を読む関数（Tree）は外から渡す。ここはファイルも git も触らない
 */
import { createHash } from 'node:crypto';
import postcss from 'postcss';
import ts from 'typescript';
import { relatedOf } from '../src/lib/page/related';
import { pageNames } from './lib/page-names';
import {
  ART_GLOB,
  ART_INDEX,
  type ArtIndex,
  cardsOf,
  globArtKey,
  layoutRelatedSpec,
  menuOf,
  RELATED,
  readArtIndex,
  readTools,
  relatedToolsSpec,
  SELF_READERS,
  selfOf,
  TOOL_CARD,
  TOOL_LAYOUT,
  TOOLS_FILE,
  type ToolsData,
} from './local-checks-facets';
import { PUBLIC_CODE, PUBLIC_DIR, type PublicRefs, publicRefs, publicTops } from './local-checks-public';

/** git の 1 つのバージョンのファイル。パスはリポジトリの直下から / で区切る */
export interface Tree {
  /** ファイルの blob の id。無ければ undefined */
  oid(path: string): string | undefined;
  /** 文字のファイルの中身 */
  read(path: string): string;
  /** すべてのファイルの道筋 */
  paths(): readonly string[];
}

/** 崩れの検査の既定の幅。scripts/layout.ts の DEFAULT_WIDTHS と同じ */
export const DEFAULT_WIDTHS = ['412t', '1000', '1280'] as const;

/** 内容がすべてのページの描画に影響するファイル（import でたどれないもの） */
export const GLOBAL_FILES = ['package.json', 'bun.lock', 'tsconfig.json', '.mise.toml'];
/** ここから import をたどったファイルも、すべてのページに影響する。ビルドの設定・ビルドの入口・レイアウト崩れの検査の道具 */
export const GLOBAL_ROOTS = ['astro.config.ts', 'scripts/node.ts', 'scripts/layout.ts'];
/**
 * メニューの表示にだけ使う出力（src/components/Rail.astro の data-art。src/lib/page/site.ts がメニューを開くときと、
 * ボタンに触れたときに読む）。崩れの検査の既定・a・b はメニューのボタンに触れないので、読まない。
 * ここからだけたどれるファイルは、すべてのページのメニューに影響し、本文には影響しない
 */
export const MENU_ROOTS = ['src/pages/menu-art.json.ts'];
/**
 * メニューを HTML に出す部品。ここからたどれるファイルはメニューの単位にも入る（本文にも入る）。
 * ここが一覧（tools.ts）を読む分は、本文の指紋に入れず、メニューの指紋に入れる（閉じたメニューは本文の検査で見ない）
 */
export const MENU_PARTS = ['src/components/Rail.astro'];
/** 崩れの検査の許可リスト。ページごとに、そのページに当たる項目だけを数える */
export const ALLOW_FILE = 'scripts/layout-allow.ts';
/** 描画を省くページの一覧 */
export const SKIP_DRAW_FILE = 'scripts/layout-skip-draw.ts';
/** 幅の境目の表 */
export const BREAKPOINTS_FILE = 'src/lib/ui/breakpoints.ts';
/** package.json の scripts のうち、ビルドとレイアウト崩れの検査に影響するもの。ほかの scripts の増減では実行し直さない */
const PACKAGE_SCRIPTS = ['build', 'layout'];

const PAGES_DIR = 'src/pages/';
const TOOLS_DIR = 'src/tools/';
/** 部品の見本（scripts/gallery.ts が開発サーバと TOOLS_GALLERY=1 のビルドにだけ足す） */
const GALLERY_DIR = 'src/gallery/';
/** import をたどって中を読むファイル */
const PARSED = /\.(ts|mts|js|mjs|astro|css)$/;
/** 共有の画像。HTML の meta と共有のメニューだけが指し、絵が変わっても配置は変わらない */
const UNSEEN = /^public\/og(\/|\.png$)/;
/** どのページからもたどれなくても描画に影響しないファイル（文書・ライセンス・型の宣言） */
const DOC = /\.(md|txt)$|\.d\.ts$/;

/* ---------- import をたどる ---------- */
/** 読み込む先の指定 1 つ。glob は import.meta.glob の型。type は型だけの読み込み（描画に影響しない） */
interface Spec {
  spec: string;
  glob?: true;
  type?: true;
}

/**
 * 構文木の節ごとに呼ぶ関数。vitest は typescript の既定の書き出しを Proxy で包み、ts.～ の参照が 1 回ごとに遅いので、
 * 先に取り出しておく
 */
const {
  forEachChild,
  isArrayLiteralExpression,
  isCallExpression,
  isExportDeclaration,
  isIdentifier,
  isImportDeclaration,
  isMetaProperty,
  isNewExpression,
  isPropertyAccessExpression,
  isStringLiteralLike,
  SyntaxKind,
} = ts;

/** TypeScript のコードが読む先。型だけの読み込みには type を付ける */
export function tsSpecs(code: string): Spec[] {
  const out: Spec[] = [];
  const str = (n: ts.Node | undefined): string | null => (n && isStringLiteralLike(n) ? n.text : null);
  const isMeta = (n: ts.Node, name: string): boolean =>
    isPropertyAccessExpression(n) &&
    n.name.text === name &&
    isMetaProperty(n.expression) &&
    n.expression.keywordToken === SyntaxKind.ImportKeyword;
  const visit = (n: ts.Node): void => {
    if (isImportDeclaration(n)) {
      const s = str(n.moduleSpecifier);
      if (s !== null)
        out.push(n.importClause?.phaseModifier === SyntaxKind.TypeKeyword ? { spec: s, type: true } : { spec: s });
    } else if (isExportDeclaration(n)) {
      const s = str(n.moduleSpecifier);
      if (s !== null) out.push(n.isTypeOnly ? { spec: s, type: true } : { spec: s });
    } else if (isCallExpression(n) && n.expression.kind === SyntaxKind.ImportKeyword) {
      const s = str(n.arguments[0]);
      if (s !== null) out.push({ spec: s });
    } else if (isCallExpression(n) && isMeta(n.expression, 'glob')) {
      const a = n.arguments[0];
      const items = a && isArrayLiteralExpression(a) ? [...a.elements] : a ? [a] : [];
      for (const e of items) {
        const s = str(e);
        if (s !== null) out.push({ spec: s, glob: true });
      }
    } else if (isNewExpression(n) && isIdentifier(n.expression) && n.expression.text === 'URL') {
      // new URL('./worker.ts', import.meta.url)
      const [a, b] = n.arguments ?? [];
      const s = str(a);
      if (s !== null && b && isMeta(b, 'url')) out.push({ spec: s });
    }
    forEachChild(n, visit);
  };
  visit(ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS));
  return out;
}

/**
 * .astro が読む先。フロントマターと、テンプレートのコメントの外の、Astro が束ねる script（属性のないもの）。
 * 属性のある script（is:inline など）は Astro がそのまま HTML に出し、中の import はブラウザの URL なのでたどらない
 * （test/pages/class-collision.test.ts と同じ）
 */
export function astroSpecs(text: string): Spec[] {
  const [whole = '', front = ''] = text.match(/^---\r?\n([\s\S]*?)\r?\n---/) ?? [];
  const template = text.slice(whole.length).replace(/<!--[\s\S]*?-->/g, '');
  const scripts = [...template.matchAll(/<script\s*>([\s\S]*?)<\/script\s*>/g)].map((m) => m[1]);
  return [front, ...scripts].flatMap(tsSpecs);
}

/** CSS の中の、同じフォルダからの相対パス（x.png）を ./x.png にする。別名・絶対パス・data: などはそのまま */
const cssRelative = (s: string): string => (/^(\.|\/|#|@|[a-z][\w+.-]*:)/i.test(s) ? s : `./${s}`);

/** CSS が読む先。@import と、url() のファイル */
export function cssSpecs(css: string): Spec[] {
  const out: Spec[] = [];
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of body.matchAll(/@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^'")\s;]+))/gi))
    out.push({ spec: cssRelative(m[1] ?? m[2] ?? m[3]) });
  for (const m of body.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^'")\s]+))\s*\)/gi)) {
    const s = cssRelative(m[1] ?? m[2] ?? m[3]);
    if (s.startsWith('.')) out.push({ spec: s });
  }
  // @import url(…) は両方の型に当たるので、1 つにする
  return [...new Map(out.map((x) => [x.spec, x])).values()];
}

const dirOf = (p: string): string => p.slice(0, p.lastIndexOf('/') + 1);
/** a/b/../c → a/c。根より上へ出たら null */
function normalize(p: string): string | null {
  const out: string[] = [];
  for (const s of p.split('/')) {
    if (s === '' || s === '.') continue;
    if (s === '..') {
      if (!out.length) return null;
      out.pop();
    } else out.push(s);
  }
  return out.join('/');
}

/** tsconfig.json の paths の別名（@lib/ → src/lib/） */
export function aliasesOf(tsconfig: string): [string, string][] {
  // tsconfig はコメントを書けるので、行のコメントを外してから読む
  const json = JSON.parse(tsconfig.replace(/^\s*\/\/.*$/gm, ''));
  const paths = (json.compilerOptions?.paths ?? {}) as Record<string, string[]>;
  return Object.entries(paths).map(([k, [v]]) => [k.replace(/\*$/, ''), `${normalize(v.replace(/\*$/, ''))}/`]);
}

/** glob の型（* と **）を正規表現にする */
function globRe(pattern: string): RegExp {
  const re = pattern
    .split('**/')
    .map((part) =>
      part
        .split('*')
        .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
        .join('[^/]*'),
    )
    .join('(?:.*/)?');
  return new RegExp(`^${re}$`);
}

/** import の指定をファイルの道筋に解決する。パッケージは null（package.json と bun.lock で数える） */
export function resolveSpec(tree: Tree, aliases: [string, string][], from: string, s: Spec): string[] {
  const spec = s.spec.replace(/[?#].*$/, '');
  const alias = aliases.find(([k]) => spec.startsWith(k));
  const raw = alias ? alias[1] + spec.slice(alias[0].length) : spec.startsWith('.') ? dirOf(from) + spec : null;
  const base = raw === null ? null : normalize(raw);
  if (base === null) return [];
  if (s.glob) {
    const re = globRe(base);
    return tree.paths().filter((p) => re.test(p));
  }
  const hit = [base, `${base}.ts`, `${base}/index.ts`, base.replace(/\.js$/, '.ts')].find(
    (f) => tree.oid(f) !== undefined,
  );
  return hit ? [hit] : [];
}

/** 読む先の指定を、中身の blob ごとに覚えておく（基点と先の木で同じ中身を 2 度読まない） */
const specCache = new Map<string, Spec[]>();
function specsOf(tree: Tree, path: string): Spec[] {
  const oid = tree.oid(path);
  if (oid === undefined || !PARSED.test(path)) return [];
  const key = `${path.endsWith('.astro') ? 'a' : path.endsWith('.css') ? 'c' : 't'}:${oid}`;
  let specs = specCache.get(key);
  if (!specs) {
    const text = tree.read(path);
    if (path.endsWith('.css')) specs = cssSpecs(text);
    else if (path.endsWith('.astro')) specs = astroSpecs(text);
    // 曲や地図のデータのような大きなファイルは読む先を持たないことが多いので、構文を読む前に外す。
    // import・export … from・import()・new URL() のどれも、import か from か URL( を含む
    else specs = /import|\bfrom\b|URL\(/.test(text) ? tsSpecs(text) : [];
    specCache.set(key, specs);
  }
  return specs;
}

/** 閉包の辺を落とすか。from から指定 s で to へ進むのをやめるとき true */
type Prune = (from: string, s: Spec, to: string) => boolean;

/**
 * roots から import をたどったファイル（roots を含む）。types を付けると、型だけの読み込みもたどる。
 * prune で辺を落とせる。by を渡すと、たどった辺を「先 → 元の集合」で書き足す
 */
export function closure(
  tree: Tree,
  aliases: [string, string][],
  roots: readonly string[],
  types = false,
  prune?: Prune,
  by?: Map<string, Set<string>>,
): Set<string> {
  const seen = new Set<string>();
  const stack = roots.filter((r) => tree.oid(r) !== undefined);
  while (stack.length) {
    const f = stack.pop() as string;
    if (seen.has(f)) continue;
    seen.add(f);
    for (const s of specsOf(tree, f)) {
      if (s.type && !types) continue;
      for (const g of resolveSpec(tree, aliases, f, s)) {
        if (prune?.(f, s, g)) continue;
        if (by) by.set(g, (by.get(g) ?? new Set()).add(f));
        if (!seen.has(g)) stack.push(g);
      }
    }
  }
  return seen;
}

/* ---------- ページとファイルの対応 ---------- */
/** 崩れの検査で開くページ（src/pages/ の .astro。下の階層を含む）。scripts/page-driver.ts の allPages と同じ */
export const pagesOf = (tree: Tree): string[] =>
  pageNames(
    tree
      .paths()
      .filter((p) => p.startsWith(PAGES_DIR))
      .map((p) => p.slice(PAGES_DIR.length)),
  );

/**
 * src/pages/ の中のファイルが属するページ。.astro はそのページ、ほかの出力は自分と同じ名前か、上のフォルダの名前の、
 * 一番近いページ。無ければ undefined。piano/versions.astro → piano/versions、solar-eclipse/s/[s].json.ts → solar-eclipse
 */
function pageNameOf(path: string, pages: ReadonlySet<string>): string | undefined {
  const rel = path.slice(PAGES_DIR.length);
  for (let p = rel.replace(/\.[^/]*$/, ''); p; p = p.slice(0, Math.max(0, p.lastIndexOf('/'))))
    if (pages.has(p)) return p;
  return undefined;
}

/** ページの部品のフォルダ（src/tools/ の中）の名前。下の階層のページは、上のページのフォルダに部品を置く */
const toolDirOf = (page: string): string => page.split('/')[0];

export interface Groups {
  pages: string[];
  /** ページ → そのページだけに影響するファイル（全ページに影響するものを除く） */
  own: Map<string, Set<string>>;
  /** すべてのページに影響するファイル */
  global: Set<string>;
  /** すべてのページのメニューに影響するファイル（MENU_ROOTS からたどったもの）。本文にも影響するものを含む */
  menu: Set<string>;
  /** global のうち、import でたどれなかった src/ のファイル。たどり方の漏れを見つけるのに使う */
  unreached: string[];
  /** ページ → ページの .astro から import でたどれるファイル（補ったものを除き、全ページに影響するものを含む） */
  reached: Map<string, Set<string>>;
  /** 一覧（tools.ts）。読めなければ null（ファイル全体で数える） */
  tools: ToolsData | null;
  /** 図柄の索引（card-art.ts）。読めなければ null（ファイル全体で数える） */
  arts: ArtIndex | null;
  /** ページ → 一覧と図柄の索引の使い方 */
  use: Map<string, Use>;
  /** メニューの単位で一覧を読むファイルが、MENU_ROOTS と MENU_PARTS だけか。違えば、メニューの単位は一覧をファイル全体で数える */
  menuToolsOk: boolean;
}

/** ページが一覧と図柄の索引をどう使うか */
export interface Use {
  /** 本文に出す図柄のキー。null なら全部（絞れない） */
  keys: Set<string> | null;
  /** 本文で一覧（tools.ts）を値として読むファイル */
  toolsBy: string[];
  /**
   * 「関連ツール」パネル（RELATED）が出すカードが relatedOf(一覧, ページ) か。パネルを読まなければ true。
   * パネルをツールのページのレイアウト（TOOL_LAYOUT）だけが読み（パネルはページ自身の id で関連ツールを出す）、
   * パネルが relatedOf(TOOLS, current) の結果をそのままカードに渡し、その TOOLS が一覧（tools.ts）なら true
   */
  relatedOk: boolean;
}

/** 図柄のブラウザ側の読み手（ToolCard の script）。ここからしか図柄の表（card-arts.ts）を読まなければ、キーで絞れる */
const ART_GLOB_READERS = ['src/scripts/card-motion.ts', 'src/scripts/card-worker.ts'];

/**
 * 「関連ツール」パネル（RELATED）が出すカードが relatedOf(一覧, ページ) か（Use.relatedOk）。パネルを読まなければ true。
 * shapeOk は、パネルが relatedOf(TOOLS, current) の結果をそのまま渡し、その TOOLS が一覧か（木ごとに 1 回決まる）
 */
const relatedOkOf = (by: Map<string, Set<string>>, shapeOk: boolean): boolean =>
  !by.has(RELATED) || (shapeOk && [...(by.get(RELATED) ?? [])].every((f) => f === TOOL_LAYOUT));

/**
 * ページが本文に出す図柄のキー。カードの部品（ToolCard）を「関連ツール」パネルだけが読み、「関連ツール」パネルをツールのページのレイアウトだけが読み、
 * 「関連ツール」パネルが一覧を直接読み、一覧を知っている部品だけが読み、
 * 図柄の索引と表をカードの部品とその script だけが読むなら、関連ツールのカードの図柄。カードを読まなければ空。ほかは null（全部）
 */
function keysOf(
  p: string,
  by: Map<string, Set<string>>,
  tools: ToolsData | null,
  relatedOk: boolean,
): Set<string> | null {
  const from = (f: string) => [...(by.get(f) ?? [])];
  const cardBy = from(TOOL_CARD);
  const artBy = from(ART_INDEX);
  const globBy = from(ART_GLOB);
  const motionBy = ART_GLOB_READERS.flatMap(from).filter((f) => !ART_GLOB_READERS.includes(f));
  if (!cardBy.length && !artBy.length && !globBy.length) return new Set();
  // 一覧を読むのは知っている部品だけ。一覧を加工してパネルに渡す部品があると、パネルが選ぶツールと relatedOf(一覧) が違う
  const toolsBy = from(TOOLS_FILE);
  const toolsKnown = toolsBy.every(
    (f) => SELF_READERS.includes(f) || f === RELATED || f === TOOL_CARD || MENU_PARTS.includes(f),
  );
  const narrow =
    toolsKnown &&
    relatedOk &&
    cardBy.every((f) => f === RELATED) &&
    artBy.every((f) => f === TOOL_CARD) &&
    globBy.every((f) => ART_GLOB_READERS.includes(f)) &&
    motionBy.every((f) => f === TOOL_CARD);
  const self = tools?.items.find((t) => t.id === p);
  if (!narrow || !tools || !self) return null;
  return new Set(relatedOf(tools.items, p).map((t) => t.ic));
}

/** ページごとに、描画に関わるファイルを集める */
/** 範囲の計算の設定 */
export interface ScopeOpts {
  /**
   * いま動いている関連ツールの選び方（src/lib/page/related.ts）の中身。渡すと、木の related.ts がこれと違うときは
   * 関連ツールで絞らない（ファイル全体で数える）。前後の画像比較のように、チェックアウトしたバージョンと違う 2 つのバージョンを比べるときに要る
   */
  related?: string;
}

/** 関連ツールの選び方のファイル */
export const RELATED_FILE = 'src/lib/page/related.ts';

/**
 * 図柄の索引（card-art.ts）を読み、図柄の表（card-arts.ts）の glob が同じキーで同じファイルを指すことを確かめる。
 * 読めないか食い違えば null（絞らない）。索引か表が同じ図柄のファイルを 2 度読んでいても null。
 * 範囲を絞るときは、索引と表から図柄のファイルへ進む辺を落とすので、ARTS の外の import（別の名前で読んだ図柄）まで落ちる
 */
function artIndexOf(tree: Tree, aliases: [string, string][]): { index: ArtIndex; files: Map<string, string> } | null {
  if (tree.oid(ART_INDEX) === undefined || tree.oid(ART_GLOB) === undefined) return null;
  const index = readArtIndex(tree.read(ART_INDEX));
  if (!index) return null;
  const files = new Map<string, string>();
  for (const [k, spec] of index.specs) {
    const fs = resolveSpec(tree, aliases, ART_INDEX, { spec });
    if (fs.length !== 1) return null;
    files.set(k, fs[0] as string);
  }
  const globbed = specsOf(tree, ART_GLOB)
    .filter((x) => x.glob)
    .flatMap((x) => resolveSpec(tree, aliases, ART_GLOB, x));
  const byKey = new Map<string, string>();
  for (const f of globbed) {
    const k = globArtKey(f);
    if (byKey.has(k) && byKey.get(k) !== f) return null;
    byKey.set(k, f);
  }
  if (byKey.size !== files.size || [...files].some(([k, f]) => byKey.get(k) !== f)) return null;
  const artSet = new Set(files.values());
  for (const [from, onlyGlob] of [
    [ART_INDEX, false],
    [ART_GLOB, true],
  ] as const) {
    const hits = specsOf(tree, from)
      .filter((x) => !x.type && (!onlyGlob || x.glob))
      .flatMap((x) => resolveSpec(tree, aliases, from, x))
      .filter((f) => artSet.has(f));
    if (new Set(hits).size !== hits.length) return null;
  }
  return { index, files };
}

/** ファイルが指す public/ のフォルダを、中身の blob とフォルダの並びごとに覚えておく */
const refsCache = new Map<string, PublicRefs>();

/** files の中の文字列が指す public/ の素材。any は、どのフォルダを指すか読めないファイルがあるか */
function publicUse(
  tree: Tree,
  files: Iterable<string>,
  assets: readonly string[],
  tops: readonly string[],
): { hit: Set<string>; any: boolean } {
  const dirs = new Set<string>();
  let any = false;
  for (const f of files) {
    const oid = tree.oid(f);
    if (oid === undefined || !PARSED.test(f)) continue;
    const key = `${f.slice(f.lastIndexOf('.'))}:${oid}:${tops.join()}`;
    let refs = refsCache.get(key);
    if (!refs) {
      refs = publicRefs(f, tree.read(f), tops);
      refsCache.set(key, refs);
    }
    for (const d of refs.dirs) dirs.add(PUBLIC_DIR + d);
    any ||= refs.any;
  }
  return { hit: new Set(assets.filter((a) => [...dirs].some((d) => a.startsWith(d)))), any };
}

/**
 * public/ の素材を、own（ページ）・menu（全ページのメニュー）・global（全ページ）に入れる。
 * - フォルダを指すファイルのあるページ・メニューに入れる。全ページに影響するファイルが指すなら global
 * - どこも指さない素材・直下のファイル・ほかの素材を読みうるファイル（PUBLIC_CODE）は global
 * - どのフォルダを指すか読めない書き方のあるページには、すべての素材を入れる。その書き方だけでは、素材を指したことにしない
 */
function placePublic(tree: Tree, own: Map<string, Set<string>>, menu: Set<string>, global: Set<string>): void {
  const all = tree.paths().filter((f) => f.startsWith(PUBLIC_DIR) && !UNSEEN.test(f));
  const isDirAsset = (f: string) => f.slice(PUBLIC_DIR.length).includes('/') && !PUBLIC_CODE.test(f);
  const assets = all.filter(isDirAsset);
  const tops = publicTops(assets);
  // import で直接読む素材は、すでに集合に入っている
  const named = new Set(assets.filter((f) => menu.has(f) || [...own.values()].some((s) => s.has(f))));
  for (const set of [global, menu, ...own.values()]) {
    const { hit, any } = publicUse(tree, set, assets, tops);
    for (const f of hit) named.add(f);
    for (const f of any ? assets : hit) set.add(f);
  }
  for (const f of all) if (!named.has(f)) global.add(f);
}

export function groupsOf(tree: Tree, opts: ScopeOpts = {}): Groups {
  const aliases = aliasesOf(tree.read('tsconfig.json'));
  const pages = pagesOf(tree);
  const pageSet = new Set(pages);
  const roots = new Map<string, string[]>(pages.map((p) => [p, []]));
  const globalRoots = [...GLOBAL_ROOTS];
  const menuRoots = MENU_ROOTS.filter((f) => tree.oid(f) !== undefined);
  for (const f of tree.paths()) {
    if (!f.startsWith(PAGES_DIR) || MENU_ROOTS.includes(f)) continue;
    const name = pageNameOf(f, pageSet);
    if (name !== undefined) roots.get(name)?.push(f);
    // ページ以外の出力（メニューの図柄の JSON・旧 URL の転送）は、全ページのメニューなどに影響するとみなす
    else globalRoots.push(f);
  }
  const global = closure(tree, aliases, globalRoots);
  for (const f of GLOBAL_FILES) if (tree.oid(f) !== undefined) global.add(f);
  /** 関連ツールの選び方が、いま動いているものと同じか */
  const relatedOk =
    opts.related === undefined || (tree.oid(RELATED_FILE) !== undefined && tree.read(RELATED_FILE) === opts.related);
  // 全ページに影響する入口から一覧や図柄を読むなら、読み手が分からないので絞らない
  const tools =
    tree.oid(TOOLS_FILE) === undefined || global.has(TOOLS_FILE) || !relatedOk
      ? null
      : readTools(tree.read(TOOLS_FILE));
  const artIdx = global.has(ART_INDEX) || global.has(ART_GLOB) || !relatedOk ? null : artIndexOf(tree, aliases);
  const arts = artIdx?.index ?? null;
  /** 図柄のキー → 図柄のファイル */
  const artFiles = artIdx?.files ?? new Map<string, string>();
  /** from の spec が、ちょうど to を指すか */
  const resolvesTo = (from: string, spec: string, to: string) =>
    resolveSpec(tree, aliases, from, { spec }).join() === to;
  const relSpec = tree.oid(RELATED) === undefined ? null : relatedToolsSpec(tree.read(RELATED));
  const layoutSpec = tree.oid(TOOL_LAYOUT) === undefined ? null : layoutRelatedSpec(tree.read(TOOL_LAYOUT));
  /**
   * 「関連ツール」パネルが relatedOf(一覧, ページ) の結果をそのままカードの部品に渡すか。パネルは一覧・関連ツールの選び方・カードの部品を
   * それぞれ直接読み、ツールのページのレイアウトは「関連ツール」パネルにページの id をそのまま渡す
   */
  const relShapeOk =
    relSpec !== null &&
    resolvesTo(RELATED, relSpec.tools, TOOLS_FILE) &&
    resolvesTo(RELATED, relSpec.related, RELATED_FILE) &&
    resolvesTo(RELATED, relSpec.card, TOOL_CARD) &&
    relSpec.all.filter((x) => resolveSpec(tree, aliases, RELATED, { spec: x }).includes(TOOL_CARD)).length === 1 &&
    layoutSpec !== null &&
    resolvesTo(TOOL_LAYOUT, layoutSpec.spec, RELATED) &&
    layoutSpec.all.filter((x) => resolveSpec(tree, aliases, TOOL_LAYOUT, { spec: x }).includes(RELATED)).length === 1;
  const own = new Map<string, Set<string>>();
  const use = new Map<string, Use>();
  for (const [p, rs] of roots) {
    // まず絞らずにたどり、図柄をどこから読むかでキーを決める。決まれば、図柄へ進む辺をキーで絞ってたどり直す
    const byAll = new Map<string, Set<string>>();
    const all = closure(tree, aliases, rs, false, undefined, byAll);
    const relOk = relatedOkOf(byAll, relShapeOk);
    const keys = arts ? keysOf(p, byAll, tools, relOk) : null;
    let set = all;
    let by = byAll;
    if (keys) {
      const drop = new Set([...artFiles].filter(([k]) => !keys.has(k)).map(([, f]) => f));
      const prune: Prune = (from, s, to) =>
        (from === ART_INDEX && drop.has(to)) || (from === ART_GLOB && !!s.glob && !keys.has(globArtKey(to)));
      by = new Map();
      set = closure(tree, aliases, rs, false, prune, by);
    }
    own.set(p, set);
    use.set(p, { keys, toolsBy: [...(by.get(TOOLS_FILE) ?? [])].sort(), relatedOk: relOk });
  }
  const reached = new Map([...own].map(([p, set]) => [p, new Set(set)]));
  const menuBy = new Map<string, Set<string>>();
  const menu = closure(tree, aliases, [...menuRoots, ...MENU_PARTS], false, undefined, menuBy);
  const menuToolsOk = [...(menuBy.get(TOOLS_FILE) ?? [])].every(
    (f) => MENU_ROOTS.includes(f) || MENU_PARTS.includes(f),
  );
  /** 型だけの読み込みもたどったファイル。ここにだけあるものは型で、ページの描画に影響しない */
  const typed = closure(tree, aliases, [...globalRoots, ...menuRoots, ...[...roots.values()].flat()], true);
  /** 部品の見本（公開しないページ）からたどれるファイル。ページからたどれなければ、どのページにも入れない */
  const gallery = closure(
    tree,
    aliases,
    tree.paths().filter((f) => f.startsWith(GALLERY_DIR)),
    true,
  );
  const unreached: string[] = [];
  for (const f of tree.paths()) {
    if (f.startsWith('src/') && !typed.has(f) && !DOC.test(f)) {
      // どのページからもたどれない src/ のファイル。ページのフォルダの中ならそのページ（見本が読んでいても入れる。
      // ビルドが fs で読むデータがある）。外なら、見本だけが読むものを除いて、すべてのページ
      const rest = f.slice(TOOLS_DIR.length);
      const m = f.startsWith(TOOLS_DIR) && rest.includes('/') ? rest.split('/')[0] : null;
      const users = m === null ? [] : pages.filter((p) => toolDirOf(p) === m);
      if (users.length) for (const p of users) own.get(p)?.add(f);
      else if (gallery.has(f)) continue;
      else {
        global.add(f);
        unreached.push(f);
      }
    }
  }
  placePublic(tree, own, menu, global);
  for (const set of own.values()) for (const f of global) set.delete(f);
  return { pages, own, global, menu, unreached, reached, tools, arts, use, menuToolsOk };
}

/* ---------- 中身の数え方 ---------- */
/** package.json のうち、描画に影響する部分。scripts は PACKAGE_SCRIPTS だけを残す */
export function packageFingerprint(text: string): string {
  const pkg = JSON.parse(text) as Record<string, unknown>;
  const scripts = (pkg.scripts ?? {}) as Record<string, string>;
  pkg.scripts = Object.fromEntries(PACKAGE_SCRIPTS.filter((k) => k in scripts).map((k) => [k, scripts[k]]));
  return JSON.stringify(pkg);
}

/**
 * 許可リストのうち、page に当たる部分。ALLOW の配列から、ほかのページの項目を除いた文字列。
 * 項目の page が文字列で読めないときや、配列が見つからないときは、ファイルの全体を返す（全ページに影響する）
 */
export function allowFingerprint(text: string, page: string): string {
  const sf = ts.createSourceFile('a.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let arr: ts.ArrayLiteralExpression | undefined;
  const visit = (n: ts.Node): void => {
    if (
      ts.isVariableDeclaration(n) &&
      ts.isIdentifier(n.name) &&
      n.name.text === 'ALLOW' &&
      n.initializer &&
      ts.isArrayLiteralExpression(n.initializer)
    )
      arr = n.initializer;
    else ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!arr) return text;
  const pageOf = (e: ts.Expression): string | null => {
    if (!ts.isObjectLiteralExpression(e)) return null;
    for (const p of e.properties)
      if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === 'page')
        return ts.isStringLiteralLike(p.initializer) ? p.initializer.text : null;
    return null;
  };
  const kept: string[] = [];
  for (const e of arr.elements) {
    const p = pageOf(e);
    if (p === null) return text;
    if (p === '*' || p === page) kept.push(e.getText(sf));
  }
  // 項目の間の区切りと空白は数えない（ほかのページの項目を消したときに、区切りの違いが残らないように）
  return `${text.slice(0, arr.getStart(sf))}[\n${kept.join('\n')}\n]${text.slice(arr.getEnd())}`;
}

/** 一覧が文字列の配列と読める場合だけ、そのページの項目に絞る */
export function skipDrawFingerprint(text: string, page: string): string {
  const sf = ts.createSourceFile('skip.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let arr: ts.ArrayLiteralExpression | undefined;
  const visit = (n: ts.Node): void => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'SKIP_DRAW' && n.initializer) {
      const init = ts.isAsExpression(n.initializer) ? n.initializer.expression : n.initializer;
      if (ts.isArrayLiteralExpression(init)) arr = init;
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!arr || arr.elements.some((e) => !ts.isStringLiteral(e))) return text;
  const kept = arr.elements.filter((e) => ts.isStringLiteral(e) && e.text === page).map((e) => e.getText(sf));
  return `${text.slice(0, arr.getStart(sf))}[${kept.join(',')}]${text.slice(arr.getEnd())}`;
}

const sha = (s: string): string => createHash('sha256').update(s).digest('hex');

/**
 * 一覧（tools.ts）のうち、page の unit に影響する部分。読めないか、知らない読み手がいれば null（ファイル全体）。
 * - 本文: 残りのコードと、読み手ごとの値（ページ自身・関連ツールのカード）。カードの部品はデータを持たず、メニューの部品の分は入れない。
 *   「関連ツール」パネルが出すカードが relatedOf(一覧, ページ) と言えない（Use.relatedOk）か、ツールのページでないのにパネルを読めば null
 * - メニュー: 残りのコードと、カテゴリと r を除いた全項目と、現在地。メニューで一覧を読むのが MENU_ROOTS と MENU_PARTS のほかにあれば null
 */
export function toolsFingerprint(g: Groups, page: string, unit: Unit): string | null {
  const d = g.tools;
  if (!d) return null;
  // m は数え方の識別子。数え方を変えたら上げ、前の数え方の記録と取り違えないようにする
  if (unit === 'menu')
    return g.menuToolsOk ? JSON.stringify({ m: 'tools-menu-1', rest: d.rest, menu: menuOf(d), current: page }) : null;
  const use = g.use.get(page);
  // 「関連ツール」パネルが relatedOf(一覧, ページ) のほかを出すなら、出るカードが分からない。
  // 一覧を props で受け取ると、パネルは一覧を読む部品（toolsBy）に出てこない
  if (use && !use.relatedOk) return null;
  const parts: Record<string, unknown> = { m: 'tools-1', rest: d.rest };
  for (const f of use?.toolsBy ?? []) {
    if (f === TOOL_CARD || MENU_PARTS.includes(f)) continue;
    if (SELF_READERS.includes(f)) parts.self = selfOf(d, page);
    else if (f === RELATED && selfOf(d, page)) parts.cards = cardsOf(relatedOf(d.items, page));
    else return null;
  }
  return JSON.stringify(parts);
}

/** 図柄の索引（card-art.ts）のうち、page の本文に影響する部分。出す図柄のキーの分と、残りのコード。絞れなければ null */
export function artIndexFingerprint(g: Groups, page: string, unit: Unit): string | null {
  const keys = g.use.get(page)?.keys;
  if (!g.arts || !keys || unit === 'menu') return null;
  const used = [...g.arts.specs].filter(([k]) => keys.has(k)).sort(([a], [b]) => (a < b ? -1 : 1));
  return JSON.stringify({ m: 'arts-1', rest: g.arts.rest, used });
}

/** ファイルの内容のうち、page の unit の描画に影響する部分の指紋。g を省くと、一覧と図柄の索引はファイル全体で数える */
export function fingerprint(tree: Tree, path: string, page: string, g?: Groups, unit: Unit = 'normal'): string {
  if (path === 'package.json') return sha(packageFingerprint(tree.read(path)));
  if (path === ALLOW_FILE) return sha(allowFingerprint(tree.read(path), page));
  if (path === SKIP_DRAW_FILE) return sha(skipDrawFingerprint(tree.read(path), page));
  const part =
    g && path === TOOLS_FILE
      ? toolsFingerprint(g, page, unit)
      : g && path === ART_INDEX
        ? artIndexFingerprint(g, page, unit)
        : null;
  return part === null ? (tree.oid(path) ?? '') : sha(part);
}

/** ページのハッシュの桁数（16 進） */
const HASH_LEN = 16;

/**
 * 崩れの検査を分けて流す単位。normal は本文（既定・a・b）、menu はメニュー。
 * 状態の名前は scripts/layout.ts の --state と同じ
 */
export const UNITS = { normal: ['既定', 'a', 'b'], menu: ['メニュー'] } as const;
export type Unit = keyof typeof UNITS;
export const UNIT_JA: Record<Unit, string> = { normal: '本文', menu: 'メニュー' };

/** 単位ごとの、ページの描画に関わるファイル（道筋 → 指紋）。メニューは本文のファイルを含めず、ハッシュで本文を含める */
function unitFiles(tree: Tree, groups: Groups, page: string): Record<Unit, Map<string, string>> {
  const fp = (fs: Iterable<string>, u: Unit) =>
    new Map([...fs].sort().map((f) => [f, fingerprint(tree, f, page, groups, u)]));
  return { normal: fp([...(groups.own.get(page) ?? []), ...groups.global], 'normal'), menu: fp(groups.menu, 'menu') };
}

const linesOf = (m: Map<string, string>): string => [...m].map(([f, h]) => `${f}\t${h}\n`).join('');

/** ページ → 単位ごとに、描画に関わるファイルの道筋と中身から作ったハッシュ。メニューのハッシュは本文のハッシュを含む */
export function pageHashes(tree: Tree, groups: Groups = groupsOf(tree)): Map<string, Record<Unit, string>> {
  const out = new Map<string, Record<Unit, string>>();
  for (const p of groups.pages) {
    const files = unitFiles(tree, groups, p);
    const normal = sha(linesOf(files.normal)).slice(0, HASH_LEN);
    const menu = sha(`normal\t${normal}\n${linesOf(files.menu)}`).slice(0, HASH_LEN);
    out.set(p, { normal, menu });
  }
  return out;
}

/**
 * 崩れの検査に時間のかかるページ。メニューだけを調べるときも、ページを開いて計算が落ち着くまで待つので、代表に選ばない。
 * 速さのためだけの一覧で、抜けていても古くても、範囲の正しさは変わらない
 */
const SLOW_PAGES = new Set(['biquad', 'doppler', 'engine', 'halo', 'jjy', 'lens', 'pid', 'raytracing', 'reverb']);

/**
 * メニューだけが変わったときに調べるページ。カテゴリごとに 1 ページと、一覧にないページ（トップ）。
 *
 * メニューの内容は、開いたときに選ぶカテゴリと現在のページのマークのほかは、どのページでも同じになる。ページの CSS は
 * main の外に適用されない（scripts/postcss-tool-scope.ts）。カテゴリごとに 1 ページ開けば、どのカテゴリの並びも 1 度は調べる。
 * 名前が変わったツールのページは本文のハッシュも変わるので、現在のページのマークの付いた名前はそのページで調べる。
 *
 * old は基点にもあるページ。新しいページは既定の幅だけで調べるので、境目の前後の幅も調べられるよう、前からあるページを先に選ぶ。
 *
 * 一覧が読めないか、メニューで一覧を知らないファイルが読むなら null（全ページ）
 */
export function menuPages(g: Groups, old: ReadonlySet<string> = new Set(g.pages)): Set<string> | null {
  if (!g.tools || !g.menuToolsOk) return null;
  const listed = new Set(g.tools.items.map((t) => t.id));
  const out = new Set(g.pages.filter((p) => !listed.has(p)));
  for (const c of new Set(g.tools.items.map((t) => t.c))) {
    const ps = g.tools.items.filter((t) => t.c === c && g.pages.includes(t.id)).map((t) => t.id);
    const p = ps.find((x) => old.has(x) && !SLOW_PAGES.has(x)) ?? ps.find((x) => old.has(x)) ?? ps[0];
    if (p !== undefined) out.add(p);
  }
  return out;
}

/* ---------- 幅の境目 ---------- */
/** 幅の境目の表（BREAKPOINTS_FILE）の名前 → 条件 */
export function breakpointTable(text: string): Map<string, string> {
  const out = new Map<string, string>();
  const visit = (n: ts.Node): void => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'BREAKPOINTS' && n.initializer) {
      let init: ts.Expression = n.initializer;
      while (ts.isAsExpression(init) || ts.isSatisfiesExpression(init) || ts.isParenthesizedExpression(init))
        init = init.expression;
      if (ts.isObjectLiteralExpression(init))
        for (const p of init.properties)
          if (
            ts.isPropertyAssignment(p) &&
            (ts.isStringLiteralLike(p.name) || ts.isIdentifier(p.name)) &&
            ts.isStringLiteralLike(p.initializer)
          )
            out.set(p.name.text, p.initializer.text);
    } else ts.forEachChild(n, visit);
  };
  visit(ts.createSourceFile('b.ts', text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS));
  return out;
}

/** 境目の条件（(min-width:1000px) など）を min:1000 の形で拾う */
const CONDITION = /\(\s*(min|max)-width\s*:\s*([\d.]+)px\s*\)/gi;
const conditionsIn = (s: string): string[] =>
  [...s.matchAll(CONDITION)].map((m) => `${m[1].toLowerCase()}:${Number(m[2])}`);
/** (--名前) を表の条件に直す */
const named = (s: string, table: Map<string, string>): string =>
  s.replace(/\(\s*(--[\w-]+)\s*\)/g, (w, n: string) => table.get(n) ?? w);

/** CSS の @media の境目。キーは「条件|直下の規則のセレクタ」。入れ子の @media も 1 つずつ数える */
/** 読めなかった CSS の境目に付ける番号。バージョンごとに違うキーにして、前後のどちらの境目も変わったとみなす */
let unparsed = 0;

/**
 * CSS の @media の境目。キーは「条件|祖先の規則 > 直下の規則のセレクタ」。入れ子の @media も 1 つずつ数える。
 * 祖先も入れるのは、.a { @media … } のように宣言だけを囲む入れ子でも、どの規則の境目かを見分けるため
 */
function cssConditions(css: string, table: Map<string, string>, add: (k: string) => void): void {
  let root: postcss.Root;
  try {
    root = postcss.parse(css);
  } catch {
    // 読めない CSS は、中の境目をすべて変わったとみなす（範囲が広がる向きに倒す）
    for (const c of conditionsIn(named(css, table))) add(`${c}|~${++unparsed}`);
    return;
  }
  const label = (n: postcss.Node): string =>
    n.type === 'rule'
      ? (n as postcss.Rule).selector
      : n.type === 'atrule'
        ? `@${(n as postcss.AtRule).name} ${(n as postcss.AtRule).params}`
        : '';
  root.walkAtRules(/^media$/i, (at) => {
    const path: string[] = [];
    for (let p = at.parent; p && p.type !== 'root'; p = p.parent) path.unshift(label(p));
    const inner = (at.nodes ?? []).map(label).filter(Boolean).join(',');
    const key = [...path, inner].join(' > ').replace(/\s+/g, ' ');
    for (const c of conditionsIn(named(at.params, table))) add(`${c}|${key}`);
  });
}

/** TS の文字列と widthQuery('--名前') の境目。コメントは構文木に入らないので数えない */
function tsConditions(code: string, table: Map<string, string>, add: (k: string) => void): void {
  const visit = (n: ts.Node): void => {
    if (
      ts.isCallExpression(n) &&
      ts.isIdentifier(n.expression) &&
      n.expression.text === 'widthQuery' &&
      n.arguments[0] &&
      ts.isStringLiteralLike(n.arguments[0])
    )
      for (const c of conditionsIn(table.get(n.arguments[0].text) ?? '')) add(`${c}|`);
    else if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n))
      for (const c of conditionsIn(named(n.text, table))) add(`${c}|`);
    ts.forEachChild(n, visit);
  };
  visit(ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS));
}

/**
 * ファイルの中の幅の境目（min-width・max-width）を数える。キーは「min:1000|…」の形。
 * - CSS（.astro の style を含む）は @media ごとに、| の後に @media の直下の規則のセレクタを付ける。
 *   同じファイルの中で 2 つの規則の境目を入れ替えたときにも、変わったとわかるようにするため
 * - TS（.astro のフロントマターと script を含む）は、文字列の中の条件と widthQuery('--名前') を、| の後を空にして数える
 * - 境目の表（BREAKPOINTS_FILE）は名前ごとに数える。2 つの名前の値を入れ替えても、変わったとわかるように
 * - (--名前) は表で条件に直す。コメントの中は数えない
 */
export function widthConditions(path: string, text: string, table: Map<string, string>): Map<string, number> {
  const out = new Map<string, number>();
  const add = (k: string) => out.set(k, (out.get(k) ?? 0) + 1);
  if (path === BREAKPOINTS_FILE)
    for (const [n, v] of breakpointTable(text)) for (const c of conditionsIn(v)) add(`${c}|${n}`);
  else if (path.endsWith('.css')) cssConditions(text, table, add);
  else if (path.endsWith('.astro')) {
    const [whole = '', front = ''] = text.match(/^---\r?\n([\s\S]*?)\r?\n---/) ?? [];
    const template = text.slice(whole.length).replace(/<!--[\s\S]*?-->/g, '');
    tsConditions(front, table, add);
    for (const m of template.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/g)) tsConditions(m[1], table, add);
    for (const m of template.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/g)) cssConditions(m[1], table, add);
    // <source media="(max-width:620px)"> などの属性
    for (const m of template.matchAll(/\bmedia\s*=\s*(?:"([^"]*)"|'([^']*)')/g))
      for (const c of conditionsIn(named(m[1] ?? m[2], table))) add(`${c}|`);
  } else tsConditions(text, table, add);
  return out;
}

/** 境目の前後の幅。min-width:1000px → 999・1000、max-width:620px → 620・621、max-width:999.98px → 999・1000 */
export function widthsAround(cond: string): string[] {
  const [kind, v] = cond.split(':');
  const x = Number(v);
  const ws = kind === 'min' ? [Math.ceil(x) - 1, Math.ceil(x)] : [Math.floor(x), Math.floor(x) + 1];
  return ws.filter((w) => w >= 200 && w <= 4000).map(String);
}

/** ファイルの 2 つのバージョンで、数の変わった境目。無いバージョンは null */
export function changedConditions(
  path: string,
  before: string | null,
  after: string | null,
  tableBefore: Map<string, string>,
  tableAfter: Map<string, string>,
): string[] {
  const a = before === null ? new Map<string, number>() : widthConditions(path, before, tableBefore);
  const b = after === null ? new Map<string, number>() : widthConditions(path, after, tableAfter);
  const changed = [...new Set([...a.keys(), ...b.keys()])].filter((k) => (a.get(k) ?? 0) !== (b.get(k) ?? 0));
  return [...new Set(changed.map((k) => k.slice(0, k.indexOf('|'))))].sort();
}

/* ---------- 範囲 ---------- */
/** 範囲のページ 1 つ */
export interface Need {
  /** 調べる単位 → 先のバージョンでのハッシュ。本文が要れば、メニューも要る（メニューのハッシュが本文を含む） */
  units: Partial<Record<Unit, string>>;
  /** 調べる幅（既定の幅と、境目の前後の幅） */
  widths: string[];
  /**
   * 範囲に入った理由。単位ごとの、基点と先で指紋の違うファイル（足した・消したものを含む）。
   * menu には normal にあるものを入れない（本文に影響するものは、ハッシュでメニューにも影響する）。新しいページは null
   */
  why: Record<Unit, string[]> | null;
}

/** 幅の並び。数の順にし、412t のようなスマホの幅は同じ数のふつうの幅の前に置く */
export function sortWidths(ws: Iterable<string>): string[] {
  return [...new Set(ws)].sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10) || b.length - a.length);
}

const TEXT = /\.(ts|mts|js|mjs|astro|css)$/;

/**
 * 範囲を決める。基点（main から分かれた点）と先（ブランチの先）で、ハッシュの違うページを返す。
 * 先にしかないページも入る。先で消えたページは入らない
 */
export function scopeOf(base: Tree, head: Tree, opts: ScopeOpts = {}, groups?: [Groups, Groups]): Map<string, Need> {
  const [gBase, gHead] = groups ?? [groupsOf(base, opts), groupsOf(head, opts)];
  const hBase = pageHashes(base, gBase);
  const hHead = pageHashes(head, gHead);
  const menuReps = menuPages(gHead, new Set(gBase.pages));
  const tBase = base.oid(BREAKPOINTS_FILE) ? breakpointTable(base.read(BREAKPOINTS_FILE)) : new Map();
  const tHead = head.oid(BREAKPOINTS_FILE) ? breakpointTable(head.read(BREAKPOINTS_FILE)) : new Map();
  /** 中身の変わった文字のファイル → 足す幅 */
  const widthCache = new Map<string, string[]>();
  const widthsFor = (f: string): string[] => {
    let ws = widthCache.get(f);
    if (ws) return ws;
    const a = base.oid(f),
      b = head.oid(f);
    ws =
      a === b || !TEXT.test(f)
        ? []
        : changedConditions(
            f,
            a === undefined ? null : base.read(f),
            b === undefined ? null : head.read(f),
            tBase,
            tHead,
          ).flatMap(widthsAround);
    widthCache.set(f, ws);
    return ws;
  };
  /** ページが新しく読み始めたか、読まなくなった文字のファイルの、すべての境目の前後の幅 */
  const allWidths = (t: Tree, f: string, table: Map<string, string>): string[] =>
    TEXT.test(f) ? changedConditions(f, null, t.read(f), table, table).flatMap(widthsAround) : [];
  const out = new Map<string, Need>();
  for (const [p, hash] of hHead) {
    const was = hBase.get(p);
    const units: Partial<Record<Unit, string>> = {};
    for (const u of Object.keys(UNITS) as Unit[]) if (was?.[u] !== hash[u]) units[u] = hash[u];
    if (!Object.keys(units).length) continue;
    // メニューだけの変更は、代表のページで調べる
    if (units.normal === undefined && menuReps && !menuReps.has(p)) continue;
    let why: Need['why'] = null;
    const extra: string[] = [];
    // 新しいページは既定の幅だけで調べる。読むファイルの境目をすべて足すと、幅が数十になるため
    if (hBase.has(p)) {
      const files = new Set([
        ...(gHead.own.get(p) ?? []),
        ...gHead.global,
        ...(gBase.own.get(p) ?? []),
        ...gBase.global,
        ...gHead.menu,
        ...gBase.menu,
      ]);
      for (const f of files) extra.push(...widthsFor(f));
      // 読み始めと読み終わりは、補ったファイル（どこからもたどれないもの）を除いた、import でたどれるものだけで比べる
      const readHead = gHead.reached.get(p) ?? new Set<string>();
      const readBase = gBase.reached.get(p) ?? new Set<string>();
      for (const f of readHead) if (!readBase.has(f)) extra.push(...allWidths(head, f, tHead));
      for (const f of readBase) if (!readHead.has(f)) extra.push(...allWidths(base, f, tBase));
      // メニューの図柄の出力が読み始めたものと、読まなくなったものも同じ
      for (const f of gHead.menu) if (!gBase.menu.has(f)) extra.push(...allWidths(head, f, tHead));
      for (const f of gBase.menu) if (!gHead.menu.has(f)) extra.push(...allWidths(base, f, tBase));
      const a = unitFiles(base, gBase, p),
        b = unitFiles(head, gHead, p);
      const diff = (u: Unit) =>
        [...new Set([...a[u].keys(), ...b[u].keys()])].filter((f) => a[u].get(f) !== b[u].get(f)).sort();
      const normal = diff('normal');
      why = { normal, menu: diff('menu').filter((f) => !normal.includes(f)) };
    }
    out.set(p, { units, widths: sortWidths([...DEFAULT_WIDTHS, ...extra]), why });
  }
  return out;
}

/** 並べて出す名前の数の上限。超えた分は「ほか N 件」にする */
const LIST_MAX = 12;
export const listOf = (xs: readonly string[], unit: string): string =>
  xs.length > LIST_MAX ? `${xs.slice(0, LIST_MAX).join('・')} ほか ${xs.length - LIST_MAX} ${unit}` : xs.join('・');

/** 範囲のページの数え方。全ページなら「全 N ページ」、ほとんどなら「N ページ（x・y を除く）」 */
export function describePages(pages: readonly string[], allPages: readonly string[]): string {
  const set = new Set(pages);
  const rest = allPages.filter((p) => !set.has(p));
  if (pages.length === allPages.length && !rest.length) return `全 ${pages.length} ページ`;
  if (pages.length > LIST_MAX && rest.length <= LIST_MAX && pages.every((p) => allPages.includes(p)))
    return `${pages.length} ページ（${rest.join('・')} を除く）`;
  return listOf(pages, 'ページ');
}

/**
 * 範囲に入った理由を、人へ出す行にする。同じページの組に影響するファイルを 1 行にまとめ、ページの多い順に並べる。
 * メニューにだけ影響するファイルの行には（メニューだけ）を付ける
 */
export function explainScope(scope: Map<string, Need>, allPages: readonly string[]): string[] {
  const fresh = [...scope].filter(([, n]) => n.why === null).map(([p]) => p);
  /** 単位とファイル → それで範囲に入ったページ */
  const byFile = new Map<string, { unit: Unit; file: string; pages: string[] }>();
  for (const [p, n] of scope)
    for (const u of ['normal', 'menu'] as const)
      for (const file of n.why?.[u] ?? []) {
        const k = `${u}|${file}`;
        const e = byFile.get(k) ?? { unit: u, file, pages: [] };
        e.pages.push(p);
        byFile.set(k, e);
      }
  /** 単位とページの組 → ファイル */
  const groups = new Map<string, { unit: Unit; pages: string[]; files: string[] }>();
  for (const { unit, file, pages } of byFile.values()) {
    const k = `${unit}|${pages.join(',')}`;
    const g = groups.get(k) ?? { unit, pages, files: [] };
    g.files.push(file);
    groups.set(k, g);
  }
  const lines = [...groups.values()]
    .sort(
      (a, b) =>
        b.pages.length - a.pages.length ||
        (a.unit === b.unit ? 0 : a.unit === 'normal' ? -1 : 1) ||
        (a.pages[0] < b.pages[0] ? -1 : 1),
    )
    .map(
      ({ unit, pages, files }) =>
        `${describePages(pages, allPages)}${unit === 'menu' ? '（メニューだけ）' : ''}: ${listOf(files.sort(), '件')}`,
    );
  if (fresh.length) lines.push(`新しいページ: ${listOf(fresh, 'ページ')}`);
  return lines;
}

export interface Narrowed {
  /** 調べるページ */
  scope: Map<string, Need>;
  /** 代表に選んだページ */
  reps: string[];
  /** 共通の変更が理由で範囲に入ったが、調べないページ */
  skipped: string[];
}

/** 許可リストの名指しの項目。読めないときは null */
function namedAllow(tree: Tree, page: string): string | null {
  if (!tree.oid(ALLOW_FILE)) return '';
  const text = tree.read(ALLOW_FILE);
  const sf = ts.createSourceFile('allow.ts', text, ts.ScriptTarget.Latest, true);
  let arr: ts.ArrayLiteralExpression | undefined;
  const visit = (n: ts.Node): void => {
    if (
      ts.isVariableDeclaration(n) &&
      ts.isIdentifier(n.name) &&
      n.name.text === 'ALLOW' &&
      n.initializer &&
      ts.isArrayLiteralExpression(n.initializer)
    )
      arr = n.initializer;
    else ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!arr) return null;
  const entries: string[] = [];
  for (const e of (arr as ts.ArrayLiteralExpression).elements) {
    if (!ts.isObjectLiteralExpression(e)) return null;
    const prop = e.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText(sf) === 'page');
    if (!prop || !ts.isPropertyAssignment(prop) || !ts.isStringLiteralLike(prop.initializer)) return null;
    if (prop.initializer.text === page) entries.push(e.getText(sf));
  }
  return JSON.stringify(entries);
}

/** 直接の変更とメニューだけのページ */
export function directPages(base: Tree, head: Tree, full: Map<string, Need>, groups: [Groups, Groups]): Set<string> {
  const [before, after] = groups;
  const users = new Map<string, Set<string>>();
  for (const g of [before, after])
    for (const [p, files] of g.own)
      for (const f of files) {
        const set = users.get(f) ?? new Set<string>();
        set.add(p);
        users.set(f, set);
      }
  const direct = new Set<string>();
  for (const [p, n] of full) {
    const own =
      n.why === null ||
      n.units.normal === undefined ||
      n.why.normal.some((f) => {
        if (f === ALLOW_FILE) {
          const a = namedAllow(base, p),
            b = namedAllow(head, p);
          return a === null || b === null || a !== b;
        }
        if (f === SKIP_DRAW_FILE) {
          const a = base.oid(f) ? skipDrawFingerprint(base.read(f), p) : '',
            b = head.oid(f) ? skipDrawFingerprint(head.read(f), p) : '';
          return a !== b;
        }
        if (f === TOOLS_FILE)
          return (
            !before.tools ||
            !after.tools ||
            JSON.stringify(selfOf(before.tools, p)) !== JSON.stringify(selfOf(after.tools, p))
          );
        if (f === `src/pages/${p}.astro` || f.startsWith(`${TOOLS_DIR}${toolDirOf(p)}/`)) return true;
        if (f.startsWith(TOOLS_DIR)) return false;
        return !before.global.has(f) && !after.global.has(f) && users.get(f)?.size === 1;
      });
    if (own) direct.add(p);
  }
  return direct;
}

const REPRESENTATIVE_PAGES = 20;

/**
 * ページ自身の変更とメニューだけのページは残し、共通の変更を代表に絞る。
 * 検査の道具の変更は絞らない。共通ファイルの網羅を先にする。
 */
export function narrowScope(
  base: Tree,
  head: Tree,
  full: Map<string, Need>,
  opts: ScopeOpts = {},
  groups?: [Groups, Groups],
): Narrowed {
  const [before, after] = groups ?? [groupsOf(base, opts), groupsOf(head, opts)];
  const layout = (tree: Tree) =>
    closure(tree, tree.oid('tsconfig.json') ? aliasesOf(tree.read('tsconfig.json')) : [], ['scripts/layout.ts']);
  const tools = new Set(
    [...layout(base), ...layout(head)].filter(
      (f) => f.startsWith('scripts/') && f !== ALLOW_FILE && f !== SKIP_DRAW_FILE,
    ),
  );
  const skipRest = (tree: Tree) =>
    tree.oid(SKIP_DRAW_FILE) ? skipDrawFingerprint(tree.read(SKIP_DRAW_FILE), '\0') : '';
  if (skipRest(base) !== skipRest(head)) tools.add(SKIP_DRAW_FILE);
  if ([...full.values()].some((n) => n.why && [...n.why.normal, ...n.why.menu].some((f) => tools.has(f))))
    return { scope: full, reps: [], skipped: [] };
  const direct = directPages(base, head, full, [before, after]);
  const shared = [...full.keys()].filter((p) => !direct.has(p));
  const order = (a: string, b: string) =>
    Number(SLOW_PAGES.has(a)) - Number(SLOW_PAGES.has(b)) || (a < b ? -1 : a > b ? 1 : 0);
  shared.sort(order);
  if (shared.length <= REPRESENTATIVE_PAGES) return { scope: full, reps: [], skipped: [] };
  const missing = new Set(shared.flatMap((p) => full.get(p)?.why?.normal ?? []));
  const selected = new Set<string>(),
    features = new Set<string>();
  const featuresOf = (p: string) => {
    const out = new Set<string>();
    for (const g of [before, after]) {
      const c = g.tools?.items.find((t) => t.id === p)?.c;
      if (c) out.add(`cat:${c}`);
      for (const f of g.reached.get(p) ?? [])
        if (f.startsWith('src/components/') || f.startsWith('src/lib/ui/')) out.add(f);
    }
    return out;
  };
  while (missing.size || selected.size < REPRESENTATIVE_PAGES) {
    let best = '',
      score = -1;
    for (const p of shared) {
      if (selected.has(p)) continue;
      const count = missing.size
        ? (full.get(p)?.why?.normal ?? []).filter((f) => missing.has(f)).length
        : [...featuresOf(p)].filter((f) => !features.has(f)).length;
      if (count > score) {
        best = p;
        score = count;
      }
    }
    if (!best || (missing.size && score === 0)) break;
    selected.add(best);
    for (const f of full.get(best)?.why?.normal ?? []) missing.delete(f);
    for (const f of featuresOf(best)) features.add(f);
  }
  const skipped = shared.filter((p) => !selected.has(p)).sort();
  return {
    scope: new Map(
      [...full].filter(([p]) => direct.has(p) || selected.has(p)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    ),
    reps: [...selected],
    skipped,
  };
}
