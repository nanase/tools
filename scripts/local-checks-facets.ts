/**
 * local-checks の範囲の計算で、全ページが読むがページごとに影響する部分が違うファイルを、構文で読んで用途ごとに数える。
 * 使うのは scripts/local-checks-scope.ts。決まりは DEVELOPMENT.md の「ローカルの検査の記録」の「範囲」
 *
 * - ツールの一覧（src/data/tools.ts）: CATS と LIST の配列を読む。指紋は、読む側のファイルの用途ごとのデータと、残りのコード
 * - 図柄の索引（src/data/card-art.ts）: 図柄の import と ARTS の対応を読む。指紋は、ページが出す図柄のキーの分と、残りのコード
 * - 読めない形（知らない式・展開・重なった id など）なら null を返し、呼び出し側はファイル全体で数える
 *
 * ファイルも git も触らない
 */
import ts from 'typescript';

export const TOOLS_FILE = 'src/data/tools.ts';
export const ART_INDEX = 'src/data/card-art.ts';
/** ブラウザで図柄のファイルを読む表。import.meta.glob で全図柄をたどる */
export const ART_GLOB = 'src/scripts/card-arts.ts';
export const TOOL_CARD = 'src/components/ToolCard.astro';
export const RELATED = 'src/components/RelatedTools.astro';
/** ツールのページのレイアウト。関連ツール（RELATED）を、ページ自身の id で出す */
export const TOOL_LAYOUT = 'src/components/ToolLayout.astro';
/** ページ自身のページ名と説明文を一覧から引く部品 */
export const SELF_READERS = [TOOL_LAYOUT, 'src/layouts/SiteLayout.astro'];

/** 構文木の式から、as・satisfies・括弧を外す */
function bare(e: ts.Expression): ts.Expression {
  let x = e;
  while (ts.isAsExpression(x) || ts.isSatisfiesExpression(x) || ts.isParenthesizedExpression(x)) x = x.expression;
  return x;
}

/**
 * const <name> = … の初期化の式。トップレベルにただ 1 つ無ければ null。
 * let・var で宣言していても null（あとで書き換えると、読んだ値と出る値が違う）
 */
function topConst(sf: ts.SourceFile, name: string): ts.Expression | null {
  const hits: ts.Expression[] = [];
  let other = false;
  for (const st of sf.statements) {
    if (!ts.isVariableStatement(st)) continue;
    const isConst = (st.declarationList.flags & ts.NodeFlags.Const) !== 0;
    for (const d of st.declarationList.declarations)
      if (ts.isIdentifier(d.name) && d.name.text === name) {
        if (isConst && d.initializer) hits.push(d.initializer);
        else other = true;
      }
  }
  return hits.length === 1 && !other ? (hits[0] as ts.Expression) : null;
}

/** n の中に、test に当たる節があるか */
const someNode = (n: ts.Node, test: (x: ts.Node) => boolean): boolean =>
  test(n) || ts.forEachChild(n, (c) => (someNode(c, test) ? true : undefined)) === true;

/** 名前で書いたプロパティの名前。計算した名前などは null */
const propName = (n: ts.PropertyName): string | null =>
  ts.isIdentifier(n) || ts.isStringLiteralLike(n) ? n.text : null;

/** ソースの範囲を目印に置き換える（後ろから） */
function cut(text: string, spans: { start: number; end: number; mark: string }[]): string {
  let out = text;
  for (const s of [...spans].sort((a, b) => b.start - a.start)) out = out.slice(0, s.start) + s.mark + out.slice(s.end);
  return out;
}

/* ---------- ツールの一覧 ---------- */
/** 一覧の 1 件。値は文字列か文字列の配列 */
export type ToolItem = Record<string, string | string[]> & { id: string; c: string; ic: string; r: string[] };

export interface ToolsData {
  cats: string[];
  items: ToolItem[];
  /** CATS と LIST の配列を目印に置き換えたソース */
  rest: string;
}

/** 一覧の項目の名前と型。ほかの名前の項目や、型の違う項目があれば読まない */
const TOOL_FIELDS: Record<string, 'string' | 'list'> = {
  id: 'string',
  c: 'string',
  t: 'string',
  d: 'string',
  ic: 'string',
  r: 'list',
  k: 'string',
};
/** 省いてもよい項目 */
const TOOL_OPTIONAL: Record<string, 'string' | 'list'> = {
  s: 'list',
};

/**
 * tools.ts を読む。読めない形なら null。
 * CATS と LIST がそれぞれ 1 つで、TOOLS が LIST をそのまま出し、項目がすべて TOOL_FIELDS と TOOL_OPTIONAL の形のときだけ読む
 */
export function readTools(text: string): ToolsData | null {
  const sf = ts.createSourceFile('tools.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const catsInit = topConst(sf, 'CATS');
  const listInit = topConst(sf, 'LIST');
  const toolsInit = topConst(sf, 'TOOLS');
  if (!catsInit || !listInit || !toolsInit) return null;
  // TOOLS = LIST.filter(…) のように出す項目を変えると、配列が読めても出るものが変わる
  const tools = bare(toolsInit);
  if (!ts.isIdentifier(tools) || tools.text !== 'LIST') return null;
  const cats = bare(catsInit);
  const list = bare(listInit);
  if (!ts.isArrayLiteralExpression(cats) || !ts.isArrayLiteralExpression(list)) return null;
  const catNames: string[] = [];
  for (const e of cats.elements) {
    if (!ts.isStringLiteralLike(e)) return null;
    catNames.push(e.text);
  }
  const items: ToolItem[] = [];
  for (const e of list.elements) {
    if (!ts.isObjectLiteralExpression(e)) return null;
    const item: Record<string, string | string[]> = {};
    for (const p of e.properties) {
      if (!ts.isPropertyAssignment(p)) return null;
      const k = propName(p.name);
      if (k === null || k in item) return null;
      const v = bare(p.initializer);
      if (ts.isStringLiteralLike(v)) item[k] = v.text;
      else if (ts.isArrayLiteralExpression(v) && v.elements.every((x) => ts.isStringLiteralLike(x)))
        item[k] = v.elements.map((x) => (x as ts.StringLiteralLike).text);
      else return null;
    }
    const names = Object.keys(item);
    if (Object.keys(TOOL_FIELDS).some((k) => !(k in item))) return null;
    for (const k of names) {
      const want = TOOL_FIELDS[k] ?? TOOL_OPTIONAL[k];
      if (want === undefined || (want === 'list') !== Array.isArray(item[k])) return null;
    }
    items.push(item as ToolItem);
  }
  if (new Set(items.map((t) => t.id)).size !== items.length) return null;
  // CATS・LIST・TOOLS は、宣言と型（typeof）と TOOLS = LIST のほかで使わない。LIST.push(…) や TOOLS.sort() で中身を変えると、
  // 読んだ配列と出る一覧が違う
  const names = new Set(['CATS', 'LIST', 'TOOLS']);
  const misuse = someNode(
    sf,
    (n) =>
      ts.isIdentifier(n) &&
      names.has(n.text) &&
      !(n.parent && ts.isVariableDeclaration(n.parent) && n.parent.name === n) &&
      !(n.parent && ts.isTypeQueryNode(n.parent)) &&
      n !== tools,
  );
  if (misuse) return null;
  const rest = cut(text, [
    { start: cats.getStart(sf), end: cats.getEnd(), mark: '<CATS>' },
    { start: list.getStart(sf), end: list.getEnd(), mark: '<LIST>' },
  ]);
  return { cats: catNames, items, rest };
}

/** 項目から、指定した名前の値だけを残す */
const pick = (t: ToolItem, ks: readonly string[]) => Object.fromEntries(ks.map((k) => [k, t[k] ?? null]));

/** ツールのページ自身に出る値（ToolLayout のページ名と共有のメニュー・SiteLayout の説明文） */
export const SELF_KEYS = ['id', 't', 'd'] as const;
/** 関連ツールのカードに出る値（ToolCard の href・図柄・見出し・説明） */
export const CARD_KEYS = ['id', 't', 'd', 'ic'] as const;

/** ページ自身の値。ツールのページでなければ null */
export const selfOf = (data: ToolsData, page: string) => {
  const t = data.items.find((x) => x.id === page);
  return t ? pick(t, SELF_KEYS) : null;
};

/** メニューに出る値。カテゴリの順と、r を除いた全項目（並びのまま）。現在地は呼び出し側がページ名で足す */
export const menuOf = (data: ToolsData) => ({
  cats: data.cats,
  items: data.items.map((t) => Object.fromEntries(Object.entries(t).filter(([k]) => k !== 'r'))),
});

/** 関連ツールのカードに出る値（選んだ順） */
export const cardsOf = (list: readonly ToolItem[]) => list.map((t) => pick(t, CARD_KEYS));

/* ---------- 図柄の索引 ---------- */
export interface ArtIndex {
  /** 図柄のキー → import の指定（'@lib/cards/arts/sq' など） */
  specs: Map<string, string>;
  /** 図柄の import 文と ARTS の内容を目印に置き換えたソース */
  rest: string;
}

/**
 * card-art.ts を読む。図柄は `import * as <キー> from '…'` と、ARTS の短縮のプロパティ（`sq,`）か `<キー>: <名前>,` の組。
 * ARTS の中に、名前空間の import で読んだものでない値があれば null。
 * 同じ図柄のファイルをほかの import でも読んでいないかは、道筋を解決する呼び出し側が確かめる
 */
export function readArtIndex(text: string): ArtIndex | null {
  const sf = ts.createSourceFile('card-art.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const ns = new Map<string, { spec: string; start: number; end: number; node: ts.Node }>();
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteralLike(st.moduleSpecifier)) continue;
    const b = st.importClause?.namedBindings;
    if (!st.importClause?.isTypeOnly && !st.importClause?.name && b && ts.isNamespaceImport(b))
      ns.set(b.name.text, { spec: st.moduleSpecifier.text, start: st.getStart(sf), end: st.getEnd(), node: st });
  }
  const init = topConst(sf, 'ARTS');
  const arts = init && bare(init);
  if (!arts || !ts.isObjectLiteralExpression(arts)) return null;
  const specs = new Map<string, string>();
  const spans: { start: number; end: number; mark: string }[] = [];
  const used = new Set<string>();
  for (const p of arts.properties) {
    let key: string | null = null;
    let name: string | null = null;
    if (ts.isShorthandPropertyAssignment(p)) key = name = p.name.text;
    else if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.initializer)) {
      key = propName(p.name);
      name = p.initializer.text;
    }
    const imp = name === null ? undefined : ns.get(name);
    if (key === null || name === null || !imp || specs.has(key)) return null;
    specs.set(key, imp.spec);
    used.add(name);
  }
  for (const n of used) {
    const imp = ns.get(n) as { start: number; end: number };
    // 行ごと外す。図柄を足し引きしても、残りのコードに空行の差を残さない
    const nl = /^\r?\n/.exec(text.slice(imp.end))?.[0].length ?? 0;
    spans.push({ start: imp.start, end: imp.end + nl, mark: '' });
  }
  // ARTS と図柄の import の外で、図柄の名前かキーを使っていれば絞れない。
  // 図柄を ARTS を通さずに読むか（sq.art(0)）、特定のキーを読む（ARTS['sq']・ARTS.sq・ART.sq）。
  // ARTS[…] の中も名前（key）だけを許す（ARTS['s' + 'q'] のような式を読まない）
  const words = new Set([...used, ...specs.keys()]);
  const kept = new Set<ts.Node>([arts, ...[...used].map((n) => ns.get(n)?.node as ts.Node)]);
  const walk = (n: ts.Node): boolean => {
    if (kept.has(n)) return false;
    if ((ts.isIdentifier(n) || ts.isStringLiteralLike(n) || ts.isPrivateIdentifier(n)) && words.has(n.text))
      return true;
    if (ts.isElementAccessExpression(n) && !ts.isIdentifier(bare(n.argumentExpression))) return true;
    return ts.forEachChild(n, (c) => (walk(c) ? true : undefined)) === true;
  };
  if (walk(sf) || !artsUseOk(sf)) return null;
  spans.push({ start: arts.getStart(sf), end: arts.getEnd(), mark: '<ARTS>' });
  return { specs, rest: cut(text, spans) };
}

/**
 * card-art.ts の中で ARTS をどう読むかが、全部の図柄を同じように扱う形だけか。特定の図柄を選ぶ読み方
 * （Object.values(ARTS).at(0)・entries.find(…)）があれば false。許すのは次の形だけ
 * - 型（typeof ARTS）
 * - 引数で引く関数。トップレベルの const <F> = (key) => …ARTS[key]…（引数は既定値のない key だけ。本体は式で、key はそこでだけ使う）。
 *   F はこのファイルの中で呼ばない（呼ぶと、ファイルの中で選んだキーの図柄を読む）
 * - トップレベルの const <E> = Object.entries(ARTS)。E は const <D> = Object.fromEntries(<E>.map(([k, m]) => [k, m.<名前>]))
 *   の形でだけ使い、D（ART・LOOP）はこのファイルの中で読まない
 */
function artsUseOk(sf: ts.SourceFile): boolean {
  const entries = new Set<string>();
  const derived = new Set<string>();
  /** 初期化の式（as などを外したもの）が e そのものの、トップレベルの const の名前 */
  const constOf = (e: ts.Node): string | null => {
    let p = e.parent;
    while (p && (ts.isAsExpression(p) || ts.isSatisfiesExpression(p) || ts.isParenthesizedExpression(p))) p = p.parent;
    const st = p?.parent?.parent;
    return p &&
      ts.isVariableDeclaration(p) &&
      ts.isIdentifier(p.name) &&
      p.initializer &&
      bare(p.initializer) === e &&
      (p.parent.flags & ts.NodeFlags.Const) !== 0 &&
      st &&
      ts.isVariableStatement(st) &&
      st.parent === sf
      ? p.name.text
      : null;
  };
  /** n の中の、text という名前の識別子の数 */
  const count = (n: ts.Node, text: string): number => {
    let k = ts.isIdentifier(n) && n.text === text ? 1 : 0;
    ts.forEachChild(n, (c) => {
      k += count(c, text);
    });
    return k;
  };
  /** n（ARTS か E の参照）が許す形か。E の名前は entries に、map を含む const の名前は derived に足す */
  const okArts = (n: ts.Identifier): boolean => {
    const p = n.parent;
    if (ts.isTypeQueryNode(p)) return true;
    if (ts.isElementAccessExpression(p) && p.expression === n) {
      const a = bare(p.argumentExpression);
      if (!ts.isIdentifier(a)) return false;
      let f: ts.Node | undefined = p.parent;
      while (f && !ts.isFunctionLike(f)) f = f.parent;
      if (!f || !ts.isArrowFunction(f) || ts.isBlock(f.body)) return false;
      // 引数はキーの 1 つだけ。既定値や残りの引数があると、呼び出しで渡したのと違うキーで引ける
      const [param] = f.parameters;
      const plain =
        f.parameters.length === 1 &&
        !!param &&
        ts.isIdentifier(param.name) &&
        param.name.text === a.text &&
        !param.initializer &&
        !param.dotDotDotToken;
      const name = constOf(f);
      if (!plain || !name || count(f.body, a.text) !== 1) return false;
      derived.add(name);
      return true;
    }
    if (
      ts.isCallExpression(p) &&
      p.arguments.length === 1 &&
      p.arguments[0] === n &&
      ts.isPropertyAccessExpression(p.expression) &&
      p.expression.getText(sf) === 'Object.entries'
    ) {
      const name = constOf(p);
      if (!name) return false;
      entries.add(name);
      return true;
    }
    return false;
  };
  const okEntries = (n: ts.Identifier): boolean => {
    const pa = n.parent;
    if (!ts.isPropertyAccessExpression(pa) || pa.expression !== n || pa.name.text !== 'map') return false;
    const call = pa.parent;
    if (!ts.isCallExpression(call) || call.expression !== pa || call.arguments.length !== 1) return false;
    const fn = call.arguments[0] as ts.Expression;
    if (!ts.isArrowFunction(fn) || fn.parameters.length !== 1) return false;
    const bind = fn.parameters[0]?.name;
    if (!bind || !ts.isArrayBindingPattern(bind) || bind.elements.length !== 2) return false;
    const [k, m] = bind.elements.map((e) => (ts.isBindingElement(e) && ts.isIdentifier(e.name) ? e.name.text : null));
    const body = bare(fn.body as ts.Expression);
    if (!k || !m || !ts.isArrayLiteralExpression(body) || body.elements.length !== 2) return false;
    const [a, b] = body.elements;
    const ok =
      !!a &&
      ts.isIdentifier(a) &&
      a.text === k &&
      !!b &&
      ts.isPropertyAccessExpression(b) &&
      ts.isIdentifier(b.expression) &&
      b.expression.text === m;
    const from = call.parent;
    if (
      !ok ||
      !ts.isCallExpression(from) ||
      from.arguments.length !== 1 ||
      from.arguments[0] !== call ||
      from.expression.getText(sf) !== 'Object.fromEntries'
    )
      return false;
    const name = constOf(from);
    if (!name) return false;
    derived.add(name);
    return true;
  };
  /** 値の参照でない名前（宣言の名前・プロパティの名前） */
  const isDeclName = (n: ts.Identifier) =>
    (ts.isVariableDeclaration(n.parent) && n.parent.name === n) ||
    (ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) ||
    (ts.isPropertyAssignment(n.parent) && n.parent.name === n);
  // ARTS の参照から E と F を、E の参照から D を決め、最後に F と D をファイルの中で読んでいないかを見る
  const refs: ts.Identifier[] = [];
  const collect = (n: ts.Node): void => {
    if (ts.isIdentifier(n) && !isDeclName(n)) refs.push(n);
    ts.forEachChild(n, collect);
  };
  collect(sf);
  for (const n of refs) {
    if (n.text === 'ARTS' && !okArts(n)) return false;
  }
  for (const n of refs) {
    if (entries.has(n.text) && !okEntries(n)) return false;
  }
  for (const n of refs) {
    if (derived.has(n.text)) return false;
  }
  return true;
}

/** 図柄のファイルの道筋から、card-arts.ts の表のキー（ファイル名。card- を除く） */
export const globArtKey = (path: string): string => path.replace(/^.*\/(card-)?|\.ts$/g, '');

/* ---------- 「関連ツール」パネル ---------- */
/** .astro のフロントマター（構文木）とテンプレート（コメントを除いた文字列） */
function astroParts(text: string): { sf: ts.SourceFile; template: string } {
  const [whole = '', front = ''] = text.match(/^---\r?\n([\s\S]*?)\r?\n---/) ?? [];
  const template = text.slice(whole.length).replace(/<!--[\s\S]*?-->/g, '');
  return { sf: ts.createSourceFile('front.ts', front, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS), template };
}

/** フロントマターの値の import。名前のまま読んだ名前（named）と、既定の名前（def）→ 指定 */
interface AstroImports {
  named: Map<string, string>;
  def: Map<string, string>;
  /** 指定 → その指定から値を読む名前の数。同じ部品を 2 つの名前で読めば 2 */
  names: Map<string, number>;
  /** 値を読む名前ごとの指定（並びのまま）。違う指定が同じファイルに解決するかは、呼び出し側が確かめる */
  all: string[];
}

/**
 * フロントマターの値の import を読む。名前空間の import（import * as x）があれば null（x.TOOLS のように、名前を数えずに読める）。
 * 別名をつけた import（{ default as X }・{ a as b }）は named に入れず、names には数える
 */
function astroImports(sf: ts.SourceFile): AstroImports | null {
  const out: AstroImports = { named: new Map(), def: new Map(), names: new Map(), all: [] };
  const add = (spec: string) => {
    out.names.set(spec, (out.names.get(spec) ?? 0) + 1);
    out.all.push(spec);
  };
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteralLike(st.moduleSpecifier) || st.importClause?.isTypeOnly)
      continue;
    const spec = st.moduleSpecifier.text;
    const c = st.importClause;
    if (c?.name) {
      out.def.set(c.name.text, spec);
      add(spec);
    }
    const b = c?.namedBindings;
    if (b && ts.isNamespaceImport(b)) return null;
    if (b && ts.isNamedImports(b))
      for (const e of b.elements) {
        if (e.isTypeOnly) continue;
        add(spec);
        if (!e.propertyName) out.named.set(e.name.text, spec);
      }
  }
  return out;
}

/**
 * テンプレートの at の位置が、式の波括弧（{…}）の外か。{cond && <X />} や {xs.map((id) => <X />)} の中に置くと、
 * 出すかどうかや渡す値が式で変わる。属性の波括弧（a={…}）は閉じてから数えるので、外にある要素には影響しない
 */
function topLevelAt(template: string, at: number): boolean {
  let depth = 0;
  for (let i = 0; i < at; i++) {
    const ch = template[i];
    if (ch === '{') depth++;
    else if (ch === '}') depth = Math.max(0, depth - 1);
    else if (depth > 0 && (ch === "'" || ch === '"' || ch === '`')) {
      // 式の中の文字列は飛ばす（'}' で深さを戻さない）。閉じなければ式の中のまま
      let j = i + 1;
      while (j < template.length && template[j] !== ch) j += template[j] === '\\' ? 2 : 1;
      if (j >= at) return false;
      i = j;
    }
  }
  return depth === 0;
}

/** n の中の、text という名前の識別子の数。interface のプロパティの名前（Props の current: …）は数えない */
function countName(n: ts.Node, text: string): number {
  let k = ts.isIdentifier(n) && n.text === text && !(ts.isPropertySignature(n.parent) && n.parent.name === n) ? 1 : 0;
  ts.forEachChild(n, (c) => {
    k += countName(c, text);
  });
  return k;
}

/**
 * const { <name> } = Astro.props がただ 1 つあり、そこで name を既定値も別名もなしに取り出すか。
 * ほかに Astro を使えば false（Astro.props.<name> を書き換えられる）
 */
function propsBind(sf: ts.SourceFile, name: string, others: 'none' | 'any'): boolean {
  const props = sf.statements.filter(
    (st) =>
      ts.isVariableStatement(st) &&
      (st.declarationList.flags & ts.NodeFlags.Const) !== 0 &&
      st.declarationList.declarations.length === 1 &&
      st.declarationList.declarations[0]?.initializer?.getText(sf) === 'Astro.props',
  );
  const bind =
    props.length === 1 ? (props[0] as ts.VariableStatement).declarationList.declarations[0]?.name : undefined;
  if (!bind || !ts.isObjectBindingPattern(bind) || (others === 'none' && bind.elements.length !== 1)) return false;
  const hit = bind.elements.filter((e) => ts.isIdentifier(e.name) && e.name.text === name);
  const e = hit[0];
  return (
    hit.length === 1 &&
    !!e &&
    !e.propertyName &&
    !e.dotDotDotToken &&
    !e.initializer &&
    !bind.elements.some((x) => x.dotDotDotToken) &&
    countName(sf, 'Astro') === 1
  );
}

/** テンプレートの中に、識別子 w があるか */
const wordIn = (text: string, w: string) => new RegExp(`(?<![\\w$])${w.replace(/\$/g, '\\$')}(?![\\w$])`).test(text);

/** 「関連ツール」パネルが読む先の指定。範囲の計算が、それぞれ一覧・関連ツールの選び方・カードの部品に解決するかを確認する */
export interface RelatedSpecs {
  tools: string;
  related: string;
  card: string;
  /** 値を読む import の指定すべて。カードの部品をほかの指定（相対と別名など）でも読んでいないかを確かめる */
  all: string[];
}

/**
 * 「関連ツール」パネル（RELATED）が、relatedOf(TOOLS, current) の結果をそのままカードに渡す形か。渡すなら読む先の指定、違えば null。
 * 許すのは次の形だけ
 * - フロントマター: TOOLS と relatedOf を名前のまま、ToolCard を既定の名前で import し、const { current } = Astro.props と
 *   const <L> = relatedOf(TOOLS, current) を 1 つずつ置く。TOOLS・relatedOf・ToolCard・current・L・Astro はほかで使わない。
 *   名前空間の import は置かない
 * - テンプレート: {<L>.map((t) => <ToolCard t={t} />)} を式の波括弧の外に 1 つだけ置き、TOOLS・relatedOf・L・ToolCard・Astro.props を
 *   ほかで使わない。カードの部品はほかの名前で import しない
 *
 * 一覧を加工して渡す（relatedOf(TOOLS.filter(…), current)）、一覧を props で受け取る、選んだカードを並べ替えるなどで、
 * パネルが出すカードと relatedOf(一覧, ページ) が違うと、関連ツールの指紋と図柄の絞り込みが合わない
 */
export function relatedToolsSpec(text: string): RelatedSpecs | null {
  const { sf, template } = astroParts(text);
  const imports = astroImports(sf);
  const tools = imports?.named.get('TOOLS');
  const related = imports?.named.get('relatedOf');
  const card = imports?.def.get('ToolCard');
  if (!imports || tools === undefined || related === undefined || card === undefined) return null;
  // カードの部品は ToolCard の名前だけで読む（別の名前でも読むと、その名前でカードを足せる）
  if (imports.names.get(card) !== 1 || !propsBind(sf, 'current', 'none')) return null;
  // const <L> = relatedOf(TOOLS, current)
  const calls = sf.statements.flatMap((st) => {
    if (!ts.isVariableStatement(st) || (st.declarationList.flags & ts.NodeFlags.Const) === 0) return [];
    return st.declarationList.declarations.filter((d) => {
      const c = d.initializer && bare(d.initializer);
      return !!c && ts.isCallExpression(c) && c.expression.getText(sf) === 'relatedOf';
    });
  });
  const decl = calls.length === 1 ? calls[0] : undefined;
  const call = decl?.initializer && bare(decl.initializer);
  if (!decl || !ts.isIdentifier(decl.name) || !call || !ts.isCallExpression(call)) return null;
  const [a, b] = call.arguments;
  if (call.arguments.length !== 2 || !a || !b || a.getText(sf) !== 'TOOLS' || b.getText(sf) !== 'current') return null;
  const list = decl.name.text;
  // import か分割代入か宣言の 1 回と、relatedOf(TOOLS, current) の 1 回だけ。x.TOOLS のようなプロパティの名前も数える
  for (const name of ['TOOLS', 'relatedOf', 'current']) if (countName(sf, name) !== 2) return null;
  if (countName(sf, list) !== 1 || countName(sf, 'ToolCard') !== 1) return null;
  const re = new RegExp(
    `\\{\\s*${list.replace(/\$/g, '\\$')}\\.map\\(\\s*\\(?\\s*([A-Za-z_$][\\w$]*)\\s*\\)?\\s*=>\\s*<ToolCard\\s+t=\\{\\s*\\1\\s*\\}\\s*\\/>\\s*\\)\\s*\\}`,
    'g',
  );
  const hits = [...template.matchAll(re)];
  if (hits.length !== 1 || !topLevelAt(template, hits[0]?.index ?? 0)) return null;
  const rest = template.replace(re, '');
  if (['TOOLS', 'relatedOf', list, 'ToolCard'].some((w) => wordIn(rest, w)) || /Astro\s*\.\s*props/.test(rest))
    return null;
  return { tools, related, card, all: imports.all };
}

/**
 * ツールのページのレイアウト（TOOL_LAYOUT）が、「関連ツール」パネルにページ自身の id をそのまま渡すか。渡すなら「関連ツール」パネルの import の指定、
 * 違えば null。許すのは、const { id, … } = Astro.props で取り出した id を書き換えず、
 * テンプレートの式の波括弧の外に <RelatedTools current={id} /> を 1 つだけ置き、「関連ツール」パネルをほかの名前で import しない形
 */
export function layoutRelatedSpec(text: string): { spec: string; all: string[] } | null {
  const { sf, template } = astroParts(text);
  const imports = astroImports(sf);
  const spec = imports?.def.get('RelatedTools');
  if (spec === undefined || imports?.names.get(spec) !== 1) return null;
  if (!propsBind(sf, 'id', 'any') || countName(sf, 'RelatedTools') !== 1) return null;
  // id は分割代入で 1 度だけ宣言し、代入しない
  const reassigned = someNode(
    sf,
    (n) =>
      (ts.isBinaryExpression(n) &&
        n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        n.operatorToken.kind <= ts.SyntaxKind.LastAssignment &&
        ts.isIdentifier(n.left) &&
        n.left.text === 'id') ||
      ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) &&
        ts.isIdentifier(n.operand) &&
        n.operand.text === 'id') ||
      ((ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isFunctionDeclaration(n)) &&
        !!n.name &&
        ts.isIdentifier(n.name) &&
        n.name.text === 'id'),
  );
  if (reassigned) return null;
  const uses = [...template.matchAll(/<RelatedTools\b[^>]*>/g)];
  const use = uses[0];
  if (uses.length !== 1 || !use || !/^<RelatedTools\s+current=\{\s*id\s*\}\s*\/>$/.test(use[0])) return null;
  // 式の中（{cond && …}・{xs.map((id) => …)}）に置くと、出すかどうかや id が変わる
  if (!topLevelAt(template, use.index ?? 0)) return null;
  return { spec, all: imports.all };
}
