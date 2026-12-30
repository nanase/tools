import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { narrowScope, scopeOf, type Tree } from '../../scripts/local-checks-scope';

function tree(files: Record<string, string>): Tree {
  return {
    oid: (p) => (p in files ? createHash('sha1').update(files[p]).digest('hex') : undefined),
    read: (p) => files[p] as string,
    paths: () => Object.keys(files).sort(),
  };
}

function fixture(count: number) {
  const files: Record<string, string> = { 'src/components/shared.ts': 'export const x = 1;', 'tsconfig.json': '{}' };
  for (let i = 0; i < count; i++)
    files[`src/pages/p${String(i).padStart(2, '0')}.astro`] =
      `---\nimport { x } from '../components/shared';\n---\n{x}`;
  return files;
}

describe('代表の範囲', () => {
  it('共通の変更を 20 ページに絞り、順番に依存しない', () => {
    const files = fixture(30),
      base = tree(files),
      head = tree({ ...files, 'src/components/shared.ts': 'export const x = 2;' });
    const full = scopeOf(base, head),
      result = narrowScope(base, head, full);
    expect(result.reps).toHaveLength(20);
    expect(result.skipped).toHaveLength(10);
    expect(narrowScope(base, head, new Map([...full].reverse())).reps).toEqual(result.reps);
    for (const [p, need] of result.scope) expect(need).toBe(full.get(p));
  });
  it('20 以下の共通変更と直接変更を残す', () => {
    const files = fixture(20),
      base = tree(files),
      head = tree({ ...files, 'src/components/shared.ts': 'export const x = 2;' });
    expect(narrowScope(base, head, scopeOf(base, head)).skipped).toEqual([]);
    const many = fixture(30),
      changed = Object.fromEntries(
        Object.entries(many).map(([p, v]) => [p, p.endsWith('.astro') ? `${v}\n<p>changed</p>` : v]),
      );
    const a = tree(many),
      b = tree(changed);
    expect(narrowScope(a, b, scopeOf(a, b)).scope.size).toBe(30);
  });
  it('共通ファイルをすべて網羅し、メニューだけのページを残す', () => {
    const files = fixture(30),
      base = tree(files),
      head = tree(files);
    const full = new Map(
      Array.from({ length: 30 }, (_, i) => [
        `p${String(i).padStart(2, '0')}`,
        { units: { normal: 'n' }, widths: [], why: { normal: [`shared-${i % 25}`], menu: [] } },
      ]),
    );
    full.set('menu', { units: { normal: undefined }, widths: [], why: { normal: [], menu: ['menu'] } });
    const result = narrowScope(base, head, full);
    expect(result.reps).toHaveLength(25);
    expect(result.scope.has('menu')).toBe(true);
  });
  it('検査の道具の変更では絞らない', () => {
    const files = {
      ...fixture(30),
      'scripts/layout.ts': "import './helper';",
      'scripts/helper.ts': 'export const x = 1;',
    };
    const base = tree(files),
      head = tree({ ...files, 'scripts/helper.ts': 'export const x = 2;' });
    const full = scopeOf(base, head);
    expect(full.size).toBe(30);
    expect(narrowScope(base, head, full).scope).toBe(full);
  });
  it('許可リストの名指しだけを直接変更として残す', () => {
    const files = fixture(30);
    const allow = (page: string, value: string) => `const ALLOW = [{ page: '${page}', selector: '${value}' }];`;
    const base = tree({ ...files, 'scripts/layout-allow.ts': allow('*', '.a') });
    const head = tree({ ...files, 'scripts/layout-allow.ts': allow('*', '.b') });
    const full = new Map(
      Array.from({ length: 30 }, (_, i) => [
        `p${String(i).padStart(2, '0')}`,
        { units: { normal: 'n' }, widths: [], why: { normal: ['scripts/layout-allow.ts'], menu: [] } },
      ]),
    );
    expect(narrowScope(base, head, full).skipped).toHaveLength(10);
    const named = tree({
      ...files,
      'scripts/layout-allow.ts': `${allow('*', '.b')}
`.replace('];', ", { page: 'p29', selector: '.x' }];"),
    });
    expect(narrowScope(base, named, full).scope.has('p29')).toBe(true);
  });
});
