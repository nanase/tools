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

/** ほかのファイルを読む書き方: from・import・import()・import.meta.glob()・new URL()・@import */
const SPEC = /(?:\bfrom|\bimport(?:\.meta\.glob)?\s*\(?|\bnew URL\(|@import)\s*\[?\s*['"]([^'"]+)['"]/g;

/** file（src からの相対パス）が読む src/tools/ のページの id。相対パスだけを見る（別名は lib と components しか指さない） */
function toolsReadBy(file: string, source: string): string[] {
  const base = new URL(file, SRC);
  return [...source.matchAll(SPEC)].flatMap(([, spec]) => {
    if (!spec.startsWith('.')) return [];
    const target = new URL(spec, base).href;
    const root = new URL('tools/', SRC).href;
    return target.startsWith(root) ? [target.slice(root.length).split('/')[0]] : [];
  });
}

/** dir の下で、allowed が許さないページを読んでいるファイルを「ファイル -> id」で返す */
const violations = (dir: string, allowed: (file: string, id: string) => boolean) =>
  walk(dir).flatMap((f) =>
    toolsReadBy(f, readFileSync(new URL(f, SRC), 'utf8'))
      .filter((id) => !allowed(f, id))
      .map((id) => `${f} -> ${id}`),
  );

describe('ページのフォルダをまたぐ読み込み', () => {
  it('読み込みの書き方を拾う', () => {
    const source = [
      "import { a } from '../b/a';",
      "export * from '../c/a';",
      "import '../d/a.css';",
      "await import('../e/a');",
      "new URL('../f/worklet.ts', import.meta.url);",
      "import.meta.glob('../g/*.json');",
      "@import '../h/a.css';",
      "import { z } from './own';",
      "import { y } from '@lib/y';",
    ].join('\n');
    expect(toolsReadBy('tools/x/a.ts', source)).toEqual(['b', 'c', 'd', 'e', 'f', 'g', 'h', 'x']);
  });

  it('tools/<id>/ は、ほかのページのフォルダを読まない', () => {
    expect(violations('tools/', (f, id) => f.split('/')[1] === id)).toEqual([]);
  });

  it('pages/<id> は、そのページのフォルダだけを読む', () => {
    expect(violations('pages/', (f, id) => f.split('/')[1].replace(/\.astro$/, '') === id)).toEqual([]);
  });

  it('lib/ と components/ は、ページのフォルダを読まない', () => {
    expect([...violations('lib/', () => false), ...violations('components/', () => false)]).toEqual([]);
  });
});
