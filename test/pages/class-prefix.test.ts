import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { PREFIX } from './class-prefix';
import { ALLOWED } from './class-prefix-allowed';

/* ページの CSS（src/tools/<id>/ の CSS）はビルドで main[data-tool="<id>"] の中だけに効くが（scripts/postcss-tool-scope.ts）、
   main の中では共通の部品にも当たる。共通の CSS と名前が重ならないよう、ページで新しく使うクラス名には接頭辞を付ける。
   今ある接頭辞のない名前は許可リストに載せ、減る方向にしか変えられないようにする */

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));
const slash = (p: string): string => p.replaceAll('\\', '/');

/** セレクタに出てくるクラス名。引用符と属性の中は見ない。エスケープは 1 文字のものだけ戻す */
function classesOf(selector: string): string[] {
  const s = selector.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""').replace(/\[[^\]]*\]/g, '[]');
  return [...s.matchAll(/\.((?:[\w-]|[^\p{ASCII}]|\\[^0-9a-fA-F\s])+)/gu)].map((m) => m[1].replace(/\\(.)/g, '$1'));
}

/** CSS のセレクタに出てくるクラス名。@keyframes の中は除く */
function cssClasses(css: string): Set<string> {
  const out = new Set<string>();
  postcss.parse(css).walkRules((rule) => {
    for (let p = rule.parent; p && p.type !== 'root'; p = p.parent)
      if (p.type === 'atrule' && /keyframes$/i.test((p as postcss.AtRule).name)) return;
    for (const c of classesOf(rule.selector)) out.add(c);
  });
  return out;
}

const cssFiles = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .map(slash)
  .filter((f) => f.endsWith('.css'));
/** ページの CSS: src/tools/<id>/ の直下の CSS */
const PAGE_CSS = /^tools\/([^/]+)\/[^/]+\.css$/;

/** 共通の CSS（ページの CSS でないもの）に出てくるクラス名 */
const shared = new Set(
  cssFiles.filter((f) => !PAGE_CSS.test(f)).flatMap((f) => [...cssClasses(readFileSync(join(SRC, f), 'utf8'))]),
);

/** ページの id → そのページの CSS が使う、共通の CSS に無いクラス名 */
const own = new Map<string, Set<string>>();
for (const f of cssFiles) {
  const id = f.match(PAGE_CSS)?.[1];
  if (!id) continue;
  const set = own.get(id) ?? own.set(id, new Set()).get(id) ?? new Set();
  for (const c of cssClasses(readFileSync(join(SRC, f), 'utf8'))) if (!shared.has(c)) set.add(c);
}

/** 接頭辞の無い名前 */
const unprefixed = (id: string): string[] =>
  [...(own.get(id) ?? [])].filter((c) => !c.startsWith(`${PREFIX[id]}-`)).sort();
const allowed = (id: string): string[] => ALLOWED[id]?.split(' ').filter(Boolean) ?? [];

describe('クラス名の接頭辞', () => {
  it('ページの CSS を集めている', () => {
    expect(own.size).toBeGreaterThan(90);
    expect(shared).toContain('prow');
    expect(own.get('adpcm')).toContain('adp-jump');
  });

  it('CSS を持つページにはどれも接頭辞があり、ページの無い接頭辞を残していない', () => {
    expect([...own.keys()].filter((id) => !PREFIX[id])).toEqual([]);
    expect(Object.keys(PREFIX).filter((id) => !own.has(id))).toEqual([]);
  });

  it('接頭辞は 2 文字以上の英数字で、ページの間で重ならない', () => {
    const values = Object.values(PREFIX);
    expect(values.filter((p) => !/^[a-z][a-z0-9]+$/.test(p))).toEqual([]);
    expect(values.filter((p, i) => values.indexOf(p) !== i)).toEqual([]);
  });

  it('共通の CSS のクラス名は、どのページの接頭辞でも始まらない', () => {
    const found = [...shared].filter((c) => Object.values(PREFIX).some((p) => c.startsWith(`${p}-`)));
    expect(found).toEqual([]);
  });

  it('ページの CSS で新しく使うクラス名には接頭辞が付いている', () => {
    const found = Object.fromEntries(
      [...own.keys()]
        .map((id) => [id, unprefixed(id).filter((c) => !allowed(id).includes(c))] as const)
        .filter(([, names]) => names.length),
    );
    expect(found).toEqual({});
  });

  it('許可リストに、もう使っていない名前と、CSS の無いページを残していない', () => {
    const found = Object.fromEntries(
      Object.keys(ALLOWED)
        .map((id) => [id, allowed(id).filter((c) => !unprefixed(id).includes(c))] as const)
        .filter(([, names]) => names.length),
    );
    expect(found).toEqual({});
    expect(Object.keys(ALLOWED).filter((id) => !own.has(id) || !allowed(id).length)).toEqual([]);
  });
});

describe('クラス名の拾い方', () => {
  it.each([
    ['.a .b>.c', ['a', 'b', 'c']],
    ['button.x:not(.y):hover', ['x', 'y']],
    ['.x[data-a=".z"]', ['x']],
    ['.x::after', ['x']],
    [".x:has(> [title='.q']) .y", ['x', 'y']],
    ['.音名', ['音名']],
    ['.foo\\+bar', ['foo+bar']],
    [':root', []],
  ])('%s', (selector, want) => {
    expect(classesOf(selector)).toEqual(want);
  });
});
