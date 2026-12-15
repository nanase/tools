import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { ALLOWED } from './class-collision-allowed';

/* CSS はページの中のどの要素にも効く。共通の CSS（複数のページが読む CSS）とページの CSS が同じクラス名を
   それぞれ単独で定義すると、互いの要素に当たって崩れる（.nt・.mg・.views・.mf）。
   ページごとに読む CSS を import からたどり、同じページで読む 2 つの CSS が同じクラスを単独で定義していないかを見る。
   クラスの多くは client.ts が実行時に付けるので、HTML ではなく CSS のセレクタどうしを比べる */

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SRC = join(ROOT, 'src');
const slash = (p: string): string => p.replaceAll('\\', '/');

/** tsconfig.json の paths の別名（@lib/ → src/lib/ など） */
const ALIAS: [string, string][] = Object.entries(
  JSON.parse(readFileSync(join(ROOT, 'tsconfig.json'), 'utf8')).compilerOptions.paths as Record<string, string[]>,
).map(([k, [v]]) => [k.replace(/\*$/, ''), join(ROOT, v.replace(/\*$/, ''))]);

/** TypeScript のコードが実行時に読み込む先（import・export … from・import()）。型だけの読み込みとコメントは除く */
function tsImportsOf(code: string): string[] {
  const out: string[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) && !n.importClause?.isTypeOnly && ts.isStringLiteral(n.moduleSpecifier))
      out.push(n.moduleSpecifier.text);
    else if (ts.isExportDeclaration(n) && !n.isTypeOnly && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier))
      out.push(n.moduleSpecifier.text);
    else if (
      ts.isCallExpression(n) &&
      n.expression.kind === ts.SyntaxKind.ImportKeyword &&
      n.arguments[0] &&
      ts.isStringLiteralLike(n.arguments[0])
    )
      out.push(n.arguments[0].text);
    ts.forEachChild(n, visit);
  };
  visit(ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS));
  return out;
}

/** ファイルが読み込む先。.astro はフロントマターと、テンプレートのコメントの外の、Astro が束ねる script の中を見る。
   Astro は属性のある script（is:inline・slot="script" など）を処理せず、そのまま HTML に出す */
function importsOf(text: string, astro: boolean): string[] {
  if (!astro) return tsImportsOf(text);
  const [whole = '', front = ''] = text.match(/^---\r?\n([\s\S]*?)\r?\n---/) ?? [];
  const template = text.slice(whole.length).replace(/<!--[\s\S]*?-->/g, '');
  const scripts = [...template.matchAll(/<script\s*>([\s\S]*?)<\/script\s*>/g)].map((m) => m[1]);
  return [front, ...scripts].flatMap(tsImportsOf);
}

/** CSS の @import の指定 */
function cssImportsOf(css: string): string[] {
  const out: string[] = [];
  postcss.parse(css).walkAtRules('import', (r) => {
    const m = r.params.match(/^(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^'")\s]+))/);
    const spec = m?.[1] ?? m?.[2] ?? m?.[3];
    if (spec) out.push(spec);
  });
  return out;
}

/** import の指定をファイルに解決する。パッケージと、?url などの付いたもの（スタイルとして読まない）は null */
function resolveImport(from: string, spec: string): string | null {
  if (spec.includes('?')) return null;
  const alias = ALIAS.find(([k]) => spec.startsWith(k));
  const base = alias
    ? join(alias[1], spec.slice(alias[0].length))
    : spec.startsWith('.')
      ? resolve(dirname(from), spec)
      : null;
  if (!base) return null;
  return (
    [base, `${base}.ts`, join(base, 'index.ts'), base.replace(/\.js$/, '.ts')].find(
      (f) => existsSync(f) && statSync(f).isFile(),
    ) ?? null
  );
}

/** ファイルから import をたどって読む CSS（src/ からの相対パス）。CSS の @import もたどる */
function cssOf(file: string, seen = new Set<string>()): string[] {
  if (seen.has(file)) return [];
  seen.add(file);
  const text = (): string => readFileSync(file, 'utf8');
  const follow = (specs: string[]): string[] =>
    specs.flatMap((spec) => {
      const f = resolveImport(file, spec);
      return f ? cssOf(f, seen) : [];
    });
  if (file.endsWith('.css')) return [slash(relative(SRC, file)), ...follow(cssImportsOf(text()))];
  if (!/\.(astro|ts)$/.test(file)) return [];
  return follow(importsOf(text(), file.endsWith('.astro')));
}

/** ページの名前（src/pages/ からの相対パス、.astro を除く）→ 読む CSS */
const pageCss = new Map(
  readdirSync(join(SRC, 'pages'), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.astro'))
    .map((f) => [slash(f).replace(/\.astro$/, ''), [...new Set(cssOf(join(SRC, 'pages', f)))]]),
);

/** CSS のエスケープの \ の後ろ。16 進（後ろの空白 1 つまで）か、ほかの 1 文字 */
const ESCAPED = /^(?:([0-9a-fA-F]{1,6})(?:\r\n|[ \t\n\r\f])?|([\s\S]))/u;
/** CSS の識別子のエスケープ（\6e ・\+）を元の文字に戻す。使えない符号位置は U+FFFD にする */
function cssUnescape(id: string): string {
  let out = '';
  for (let i = 0; i < id.length; i++) {
    const m = id[i] === '\\' ? id.slice(i + 1).match(ESCAPED) : null;
    if (!m) {
      out += id[i];
      continue;
    }
    i += m[0].length;
    const cp = m[1] ? Number.parseInt(m[1], 16) : -1;
    out += m[2] ?? (cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? '\ufffd' : String.fromCodePoint(cp));
  }
  return out;
}

/** セレクタが 1 つのクラスだけで要素を選ぶとき（.x・.x:hover・.x::before・.x[hidden]・button.x）、そのクラス名。
   祖先や兄弟の条件があるもの（.prow .v）と、ほかのクラスや id と組むもの（.mf-row.on・#x.prow・.on:is(.mf-row)）は null */
function soleClass(selector: string): string | null {
  /* 括弧と属性の中（引用符の中を含む）を除いた外側の文字と、外側の :is()・:where() の中身を分ける。
     :is() の中身は、さらに内側の括弧（:not(.off) の .off など）を除いて見る。
     エスケープは、括弧や結合子と取り違えないよう先に 1 まとまりで読む。外側の文字ではエスケープを残し、plain では _ に置き換える */
  const t = selector.trim();
  let s = '';
  let plain = '';
  let depth = 0;
  let quote = '';
  let arg = '';
  let collect = false;
  const anyOf: string[] = [];
  for (let i = 0; i < t.length; i++) {
    let ch = t[i];
    if (ch === '\\') {
      ch += t.slice(i + 1).match(ESCAPED)?.[0] ?? '';
      i += ch.length - 1;
      if (depth === 0) {
        s += ch;
        plain += '_';
      } else if (depth === 1) arg += '_';
      continue;
    }
    if (quote) {
      if (ch === quote) quote = '';
      continue;
    }
    if (depth > 0 && (ch === '"' || ch === "'")) quote = ch;
    else if (ch === '(' || ch === '[') {
      if (depth === 0) {
        collect = ch === '(' && /:(?:is|where)$/.test(plain);
        arg = '';
      }
      depth++;
    } else if (ch === ')' || ch === ']') {
      depth--;
      if (depth === 0 && collect) anyOf.push(arg);
    } else if (depth === 0) {
      s += ch;
      plain += ch;
    } else if (depth === 1) arg += ch;
  }
  if (/[\s>+~#]/.test(plain)) return null;
  /* :is(.a,#b) のように、どの選択肢もクラスか id を求めるなら、ほかのクラスと組むのと同じ */
  if (anyOf.some((a) => a.split(',').every((x) => /[.#]/.test(x)))) return null;
  const classes = [...s.matchAll(/\.((?:[\w-]|[^\p{ASCII}]|\\(?:[0-9a-fA-F]{1,6}(?:\r\n|[ \t\n\r\f])?|[\s\S]))+)/gu)];
  return classes.length === 1 ? cssUnescape(classes[0][1]) : null;
}

/** CSS が単独で定義するクラス名。入れ子の規則（#p-x{.prow{…}}）は祖先から指すので数えない */
function soleClasses(css: string): Set<string> {
  const out = new Set<string>();
  postcss.parse(css).walkRules((rule) => {
    for (let p: postcss.Node | postcss.Document | undefined = rule.parent; p; p = p.parent)
      if (p.type === 'rule') return;
    for (const s of rule.selectors) {
      const c = soleClass(s);
      if (c) out.add(c);
    }
  });
  return out;
}

interface Collision {
  name: string;
  page: string;
  /** 共通の CSS。共通の CSS どうしなら、読むページの多い方 */
  base: string;
  /** 同じ名前を定義するもう一方の CSS */
  over: string;
}

/** 同じページで読む共通の CSS とページの CSS（または共通の CSS どうし）が、同じクラスを単独で定義している組 */
function collisions(pages: Map<string, string[]>, read: (css: string) => string): Collision[] {
  const users = new Map<string, number>();
  for (const files of pages.values()) for (const f of files) users.set(f, (users.get(f) ?? 0) + 1);
  const shared = (f: string) => (users.get(f) ?? 0) > 1;
  const memo = new Map<string, Set<string>>();
  const classes = (f: string) => memo.get(f) ?? memo.set(f, soleClasses(read(f))).get(f) ?? new Set();
  const out: Collision[] = [];
  for (const [page, files] of pages) {
    const order = [...files].sort((a, b) => (users.get(b) ?? 0) - (users.get(a) ?? 0) || a.localeCompare(b));
    order.forEach((base, i) => {
      if (!shared(base)) return;
      for (const over of order.slice(i + 1))
        for (const name of classes(base)) if (classes(over).has(name)) out.push({ name, page, base, over });
    });
  }
  return out;
}

/** 照合のキー。2 つの CSS は名前の順に並べ、どちらを共通の CSS と数えるかが変わってもキーを変えない */
const key = (c: Collision): string => JSON.stringify([c.name, c.page, ...[c.base, c.over].sort()]);

describe('クラス名の衝突', () => {
  const found = collisions(pageCss, (f) => readFileSync(join(SRC, f), 'utf8'));
  const listed = ALLOWED.flatMap((a) =>
    a.pages.map((page) => key({ ...a, page, over: a.over ?? `tools/${page}/style.css` })),
  );
  const allowed = new Set(listed);

  it('ページごとに読む CSS をたどれている', () => {
    expect(pageCss.size).toBeGreaterThan(100);
    /* どのページからもたどれない CSS があれば、読み込み方をたどり損ねている */
    const all = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css'));
    const reached = new Set([...pageCss.values()].flat());
    expect(all.map(slash).filter((f) => !reached.has(f))).toEqual([]);
    expect(pageCss.get('focusing-mask')).toEqual(
      expect.arrayContaining(['styles/site.css', 'tools/focusing-mask/style.css']),
    );
    expect(pageCss.get('organ')).toContain('styles/instrument.css');
  });

  it('src/tools/<id>/ の CSS は、そのページだけが読む', () => {
    /* ビルドでフォルダの名前を data-tool の値にして包むので（scripts/postcss-tool-scope.ts）、ほかのページが読むと効かない */
    const found = [...pageCss].flatMap(([page, files]) =>
      files.filter((f) => /^tools\/[^/]+\/[^/]+\.css$/.test(f) && f.split('/')[1] !== page).map((f) => `${page}: ${f}`),
    );
    expect(found).toEqual([]);
  });

  it('許可リストにない衝突がない', () => {
    expect(found.map(key).filter((k) => !allowed.has(k))).toEqual([]);
  });

  it('許可リストに、もう衝突していない項目が残っていない', () => {
    const now = new Set(found.map(key));
    expect([...allowed].filter((k) => !now.has(k))).toEqual([]);
  });

  it('許可リストに同じページを 2 度載せず、ページのない項目を残さない', () => {
    expect(listed.length).toBe(allowed.size);
    expect(ALLOWED.filter((a) => a.pages.length === 0).map((a) => a.name)).toEqual([]);
  });
});

describe('衝突の見分け方', () => {
  /** 共通の CSS（common.css）を a・b の 2 ページが読み、ページの CSS（page.css）を a が読む */
  const check = (common: string, page: string): string[] =>
    collisions(
      new Map([
        ['a', ['common.css', 'page.css']],
        ['b', ['common.css']],
      ]),
      (f) => (f === 'common.css' ? common : page),
    ).map((c) => c.name);

  it.each([
    [
      '.nt（チューナーの音名表示と行の印）',
      '.nt{visibility:hidden}.nt.on{visibility:visible}',
      '.nt{font:700 76px/84px var(--mono)}',
    ],
    [
      '.mg（拡大鏡の格子とメニューの枠）',
      '.mg{break-inside:avoid}.mg h2{font-size:12px}',
      '.mg{display:grid;background:var(--line)}',
    ],
    [
      '.views（図の並びとトップの表示の切り替え）',
      '.views{display:inline-flex;border:1px solid}',
      '@media (--pc){.views{display:grid}}',
    ],
    ['.mf（マスクの正面と音の行の枠）', '.mf{padding:8px}.mf[hidden]{display:none}', '.mf{display:grid}'],
  ])('%s を見つける', (_, common, page) => {
    expect(check(common, page).length).toBeGreaterThan(0);
  });

  it('状態の名前（.on）をほかのクラスと組んで使うだけなら、衝突にしない', () => {
    expect(check('.mf-row.on{background:var(--inset)}.seg button.on{color:red}', '.tab.on{color:blue}')).toEqual([]);
  });

  it('ページが共通の部品の中身を祖先から指定するだけなら、衝突にしない', () => {
    expect(check('.prow{display:grid}.prow .v{gap:4px}', '#p-x .prow{gap:0}.a-fig .prow .v{gap:2px}')).toEqual([]);
  });

  it('同じページで読まない CSS どうしは、衝突にしない', () => {
    const found = collisions(
      new Map([
        ['a', ['common.css']],
        ['b', ['common.css']],
        ['c', ['page.css']],
      ]),
      (f) => (f === 'common.css' ? '.mf{padding:8px}' : '.mf{display:grid}'),
    );
    expect(found).toEqual([]);
  });

  it('相手の CSS が違えば、同じ名前とページでも別の衝突として数える', () => {
    const found = collisions(
      new Map([
        ['a', ['common.css', 'page.css', 'extra.css']],
        ['b', ['common.css']],
      ]),
      () => '.tgrid{gap:0}',
    );
    expect(new Set(found.map(key)).size).toBe(2);
  });

  it('入れ子の規則は、祖先から指すので数えない', () => {
    expect(check('.prow{display:grid}', '#p-x{.prow{gap:0}}@media (--pc){.a{color:red}}')).toEqual([]);
    expect(check('.prow{display:grid}', '@media (--pc){.prow{gap:0}}')).toEqual(['prow']);
  });

  it.each([
    ["import '../tools/x/style.css';", ['../tools/x/style.css']],
    ["import Panel from '@components/Panel.astro';", ['@components/Panel.astro']],
    ["import {\n  a,\n  b,\n} from './params';", ['./params']],
    ["export { a } from './a';", ['./a']],
    ["const [m] = await Promise.all([import('./panel.css')]);", ['./panel.css']],
    ["import type { A } from './types';\nexport type { B } from './b';\ntype M = typeof import('./m');", []],
    ["// import './unused.css';\n/* import './old.css'; */", []],
    ["const g = import.meta.glob('**/*.astro');\nimport './after.css';", ['./after.css']],
  ])('%s の読み込み先を拾う', (code, want) => {
    expect(importsOf(code, false)).toEqual(want);
  });

  it('.astro はフロントマターと、束ねる script の中だけを見る', () => {
    const astro =
      "---\nimport A from './a.astro';\n---\n<p>import './text.css';</p>\n<script>import './client';</script>\n<script is:inline>import './inline';</script>";
    expect(importsOf(astro, true)).toEqual(['./a.astro', './client']);
    const commented =
      "---\n// <script>import './front.css';</script>\n---\n<!-- <script>import './old.css';</script> -->\n<script slot=\"script\">import './raw';</script>";
    expect(importsOf(commented, true)).toEqual([]);
  });

  it('CSS の @import をたどる', () => {
    expect(
      cssImportsOf('@import "./theme (dark).css";@import url(\'./a.css\') screen;@import url(./b.css);.x{}'),
    ).toEqual(['./theme (dark).css', './a.css', './b.css']);
  });

  it.each([
    ['.x', 'x'],
    ['.x:hover', 'x'],
    ['.x::before', 'x'],
    ['.x[data-l="a b"]', 'x'],
    ['button.x:not(.y)', 'x'],
    ['.x:has(> .y .z)', 'x'],
    ['.x.on', null],
    ['#p .x', null],
    ['.p>.x', null],
    ['.p+.x', null],
    ['#x.y', null],
    [':is(.x,.y)', null],
    ['.x[data-a="] a"]', 'x'],
    ['.音名', '音名'],
    ['.nt音名', 'nt音名'],
    ['.\\6e t', 'nt'],
    ['.foo\\+bar', 'foo+bar'],
    ['.nt\\(a\\)', 'nt(a)'],
    ['.x[data-a="a\\""].on', null],
    ['.on:is(.mf-row)', null],
    ['.m-sub:where(.sans,#x)', null],
    ['.x:is(:hover,:focus-visible)', 'x'],
    ['.x:where(:not(.off))', 'x'],
    ['.x:is(.a,:not(.off))', 'x'],
    ['.\\6e\tt', 'nt'],
    ['.\\110000', '\ufffd'],
  ])('%s → %s', (selector, name) => {
    expect(soleClass(selector)).toBe(name);
  });
});
