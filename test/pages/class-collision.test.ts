import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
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

const IMPORT = /(?:^|[\s;])(?:import|export)\s+(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm;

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
  return [base, `${base}.ts`, join(base, 'index.ts')].find((f) => existsSync(f) && statSync(f).isFile()) ?? null;
}

/** ファイルから import をたどって読む CSS（src/ からの相対パス） */
function cssOf(file: string, seen = new Set<string>()): string[] {
  if (seen.has(file)) return [];
  seen.add(file);
  if (file.endsWith('.css')) return [slash(relative(SRC, file))];
  if (!/\.(astro|ts)$/.test(file)) return [];
  return [...readFileSync(file, 'utf8').matchAll(IMPORT)].flatMap(([, spec]) => {
    const f = resolveImport(file, spec);
    return f ? cssOf(f, seen) : [];
  });
}

/** ページの名前（src/pages/ からの相対パス、.astro を除く）→ 読む CSS */
const pageCss = new Map(
  readdirSync(join(SRC, 'pages'), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.astro'))
    .map((f) => [slash(f).replace(/\.astro$/, ''), [...new Set(cssOf(join(SRC, 'pages', f)))]]),
);

/** セレクタが 1 つのクラスだけで要素を選ぶとき（.x・.x:hover・.x::before・.x[hidden]・button.x）、そのクラス名。
   祖先や兄弟の条件があるもの（.prow .v）と、ほかのクラスや id と組むもの（.mf-row.on・#x.prow）は null */
function soleClass(selector: string): string | null {
  let s = '';
  let depth = 0;
  for (const ch of selector.trim()) {
    if (ch === '(' || ch === '[') depth++;
    if (depth === 0) s += ch;
    if (ch === ')' || ch === ']') depth--;
  }
  if (/[\s>+~#]/.test(s)) return null;
  const classes = [...s.matchAll(/\.([\w-]+)/g)];
  return classes.length === 1 ? classes[0][1] : null;
}

/** CSS が単独で定義するクラス名 */
function soleClasses(css: string): Set<string> {
  const out = new Set<string>();
  postcss.parse(css).walkRules((rule) => {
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

const key = (c: { name: string; base: string; page: string }): string => `.${c.name}: ${c.page}（${c.base}）`;

describe('クラス名の衝突', () => {
  const found = collisions(pageCss, (f) => readFileSync(join(SRC, f), 'utf8'));
  const allowed = new Set(ALLOWED.flatMap((a) => a.pages.map((page) => key({ ...a, page }))));

  it('ページごとに読む CSS をたどれている', () => {
    expect(pageCss.size).toBeGreaterThan(100);
    expect(pageCss.get('focusing-mask')).toEqual(
      expect.arrayContaining(['styles/site.css', 'tools/focusing-mask/style.css']),
    );
    expect(pageCss.get('organ')).toContain('styles/instrument.css');
  });

  it('許可リストにない衝突がない', () => {
    const fresh = found
      .filter((c) => !allowed.has(key(c)))
      .map((c) => `.${c.name}: ${c.page}（${c.base} と ${c.over}）`);
    expect(fresh).toEqual([]);
  });

  it('許可リストに、もう衝突していない項目が残っていない', () => {
    const now = new Set(found.map(key));
    expect([...allowed].filter((k) => !now.has(k))).toEqual([]);
  });

  it('許可リストに同じページを 2 度載せない', () => {
    const keys = ALLOWED.flatMap((a) => a.pages.map((page) => key({ ...a, page })));
    expect(keys.length).toBe(allowed.size);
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
  ])('%s → %s', (selector, name) => {
    expect(soleClass(selector)).toBe(name);
  });
});
