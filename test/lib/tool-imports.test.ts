import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * src/tools/<id>/ はそのページだけのものを置く。2 枚以上のページが使うものは lib/ か components/ へ移す。
 * design/components.md・DEVELOPMENT.md
 */
const SRC = new URL('../../src/', import.meta.url);
const walk = (dir: string): string[] =>
  readdirSync(new URL(dir, SRC), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(`${dir}${d.name}/`) : /\.(ts|astro|css)$/.test(d.name) ? [`${dir}${d.name}`] : [],
  );

/**
 * 読み込みになりうるパス: 相対か /src/ で始まる文字列と、引用符のない url()。
 * 書き方（import・glob の配列・new URL・script の src など）を数え上げないので、文字列はすべて拾う。リンクの href は除く
 */
const SPEC = /(?<!href=)(?:['"`]|url\(\s*)((?:\.{1,2}|\/src)\/[^'"`()\s]*)/g;

/** file（src からの相対パス）が指す src/tools/ の中のパス（`<id>/…`） */
function toolPaths(file: string, source: string): string[] {
  const root = new URL('tools/', SRC).href;
  return [...source.matchAll(SPEC)].flatMap(([, spec]) => {
    const target = spec.startsWith('/src/') ? new URL(spec.slice(5), SRC) : new URL(spec, new URL(file, SRC));
    return target.href.startsWith(root) ? [target.href.slice(root.length)] : [];
  });
}

/** カードの図柄を集めるファイル。ツールの本体を使う図柄（tools/<id>/card-<キー>.ts）だけは読んでよい */
const CARD_REGISTRY = ['data/card-art.ts', 'scripts/card-arts.ts'];

/** file が tools/<path> を読んでよいか */
function allowed(file: string, path: string): boolean {
  const id = path.split('/')[0];
  const [top, name] = file.split('/');
  if (top === 'tools') return name === id;
  if (top === 'pages') return name.replace(/\.astro$/, '') === id;
  return CARD_REGISTRY.includes(file) && /^[^/]+\/card-[^/]+$/.test(path);
}

describe('ページのフォルダをまたぐ読み込み', () => {
  it('読み込みの書き方を拾う', () => {
    const source = [
      "import { a } from '../b/a';",
      "import '../c/a.css';",
      "await import(/* @vite-ignore */ '../d/a');",
      'await import(`../e/$' + '{name}`);',
      "import.meta.glob<M>(['./own/*.ts', '../f/*.ts']);",
      '<script src="../g/client.ts"></script>',
      '@import url(../h/a.css);',
      "import y from '/src/tools/i/y';",
      '<a href="../j/">j</a>',
      "import { z } from '@lib/z';",
    ].join('\n');
    const ids = toolPaths('tools/x/a.ts', source).map((p) => p.split('/')[0]);
    expect(ids).toEqual(['b', 'c', 'd', 'e', 'x', 'f', 'g', 'h', 'i']);
  });

  it('読んでよいのは、そのページと、カードの図柄を集めるファイルだけ', () => {
    expect(allowed('tools/a/x.ts', 'a/y')).toBe(true);
    expect(allowed('pages/a.astro', 'a/y')).toBe(true);
    expect(allowed('pages/a/c/[c].json.ts', 'a/y')).toBe(true);
    expect(allowed('data/card-art.ts', 'a/card-a')).toBe(true);
    expect(allowed('tools/a/x.ts', 'b/y')).toBe(false);
    expect(allowed('pages/a.astro', 'b/y')).toBe(false);
    expect(allowed('data/card-art.ts', 'a/y')).toBe(false);
    expect(allowed('lib/x.ts', 'a/card-a')).toBe(false);
  });

  it('src/ のどのファイルも、ほかのページのフォルダを読まない', () => {
    const found = walk('').flatMap((f) =>
      toolPaths(f, readFileSync(new URL(f, SRC), 'utf8'))
        .filter((p) => !allowed(f, p))
        .map((p) => `${f} -> tools/${p}`),
    );
    expect(found).toEqual([]);
  });
});
