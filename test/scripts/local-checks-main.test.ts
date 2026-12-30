import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { commonPages, mainDecision } from '../../scripts/local-checks-main';
import { groupsOf, scopeOf, type Tree } from '../../scripts/local-checks-scope';

function tree(files: Record<string, string>): Tree {
  return {
    oid: (p) => (p in files ? createHash('sha1').update(files[p]).digest('hex') : undefined),
    read: (p) => files[p] as string,
    paths: () => Object.keys(files).sort(),
  };
}

describe('main の検査', () => {
  it('記録と祖先、共通の変更のページ数で決める', () => {
    expect(mainDecision(false, false, 0)).toBe('all');
    expect(mainDecision(true, false, 0)).toBe('all');
    expect(mainDecision(true, true, 20)).toBe('skip');
    expect(mainDecision(true, true, 21)).toBe('scope');
  });
  it('直接の変更と共通の変更があるページも数える', () => {
    const files: Record<string, string> = { 'tsconfig.json': '{}', 'src/lib/shared.ts': 'export const x = 1;' };
    for (let i = 0; i < 21; i++) files[`src/pages/p${i}.astro`] = `---\nimport { x } from '../lib/shared';\n---\n{x}`;
    const base = tree(files),
      head = tree({
        ...files,
        'src/lib/shared.ts': 'export const x = 2;',
        'src/pages/p0.astro': `${files['src/pages/p0.astro']}<p>変更</p>`,
        'src/pages/new.astro': "---\nimport { x } from '../lib/shared';\n---\n{x}",
      });
    const groups = [groupsOf(base), groupsOf(head)] as [ReturnType<typeof groupsOf>, ReturnType<typeof groupsOf>];
    const pages = commonPages(base, head, scopeOf(base, head, {}, groups), groups);
    expect(pages).toHaveLength(22);
    expect(pages).toContain('new');
    expect(pages).toContain('p0');
    expect(mainDecision(true, true, pages.length)).toBe('scope');
  });
  it('許可リストで名指しと全ページの項目を同時に変えても共通として数える', () => {
    const files: Record<string, string> = {
      'tsconfig.json': '{}',
      'scripts/layout.ts': "import './layout-allow';",
      'scripts/layout-allow.ts': "const ALLOW = [{ page: '*', selector: '.a' }, { page: 'p0', selector: '.old' }];",
    };
    for (let i = 0; i < 21; i++) files[`src/pages/p${i}.astro`] = '<p>ページ</p>';
    const base = tree(files),
      head = tree({
        ...files,
        'scripts/layout-allow.ts': "const ALLOW = [{ page: '*', selector: '.b' }, { page: 'p0', selector: '.new' }];",
      });
    const groups = [groupsOf(base), groupsOf(head)] as [ReturnType<typeof groupsOf>, ReturnType<typeof groupsOf>];
    expect(commonPages(base, head, scopeOf(base, head, {}, groups), groups)).toHaveLength(21);
  });
  it('一覧を読めない変更は共通として数える', () => {
    const files: Record<string, string> = {
      'tsconfig.json': '{}',
      'src/data/tools.ts': 'export const TOOLS = old;',
      'src/components/shared.ts': "import { TOOLS } from '../data/tools'; console.log(TOOLS);",
    };
    for (let i = 0; i < 21; i++)
      files[`src/pages/p${i}.astro`] = "---\nimport '../components/shared';\n---\n<p>ページ</p>";
    const base = tree(files),
      head = tree({ ...files, 'src/data/tools.ts': 'export const TOOLS = next;' });
    const groups: [ReturnType<typeof groupsOf>, ReturnType<typeof groupsOf>] = [groupsOf(base), groupsOf(head)];
    expect(commonPages(base, head, scopeOf(base, head, {}, groups), groups)).toHaveLength(21);
  });
});
