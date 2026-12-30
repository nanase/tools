import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { formatBlock, parseBlock, unmet, verify } from '../../scripts/local-checks-record';
import { type Need, narrowScope, scopeOf, type Tree } from '../../scripts/local-checks-scope';
import { representativeSummary, selectScope } from '../../scripts/local-checks-selection';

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
    expect(narrowScope(base, head, scopeOf(base, head)).reps).toEqual([]);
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
    const full = new Map<string, Need>(
      Array.from({ length: 30 }, (_, i) => [
        `p${String(i).padStart(2, '0')}`,
        { units: { normal: 'n' }, widths: [], why: { normal: [`shared-${i % 25}`], menu: [] } },
      ]),
    );
    full.set('menu', { units: { menu: 'm' }, widths: [], why: { normal: [], menu: ['menu'] } });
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
    const full = new Map<string, Need>(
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
  it('描画を省く一覧の項目は直接変更として残す', () => {
    const files = {
      ...fixture(30),
      'scripts/layout.ts': "import './layout-skip-draw';",
      'scripts/layout-skip-draw.ts': "export const SKIP_DRAW = ['p28'] as const;",
    };
    const base = tree(files);
    const head = tree({
      ...files,
      'src/components/shared.ts': 'export const x = 2;',
      'scripts/layout-skip-draw.ts': "export const SKIP_DRAW = ['p29'] as const;",
    });
    const full = scopeOf(base, head),
      result = narrowScope(base, head, full);
    expect(result.scope.has('p28')).toBe(true);
    expect(result.scope.has('p29')).toBe(true);
    expect(result.reps).toHaveLength(20);
    expect(result.skipped).toHaveLength(8);
    const only = tree({ ...files, 'scripts/layout-skip-draw.ts': "export const SKIP_DRAW = ['p29'] as const;" });
    expect([...narrowScope(base, only, scopeOf(base, only)).scope.keys()].sort()).toEqual(['p28', 'p29']);
  });
  it('省略一覧の項目以外の変更は検査の道具の変更として絞らない', () => {
    const files = {
      ...fixture(30),
      'scripts/layout.ts': "import './layout-skip-draw';",
      'scripts/layout-skip-draw.ts': "export const SKIP_DRAW = ['p28'] as const;\nexport const extra = 1;",
    };
    const base = tree(files),
      head = tree({
        ...files,
        'src/components/shared.ts': 'export const x = 2;',
        'scripts/layout-skip-draw.ts': "export const SKIP_DRAW = ['p28'] as const;\nexport const extra = 2;",
      });
    const full = scopeOf(base, head);
    expect(full.size).toBe(30);
    expect(narrowScope(base, head, full).scope).toBe(full);
  });
  it('直接変更と共通変更が混ざっても直接のページを残す', () => {
    const files = fixture(30),
      base = tree(files);
    const head = tree({
      ...files,
      'src/components/shared.ts': 'export const x = 2;',
      'src/pages/p29.astro': `${files['src/pages/p29.astro']}<p>変更</p>`,
    });
    const result = narrowScope(base, head, scopeOf(base, head));
    expect(result.scope.has('p29')).toBe(true);
    expect(result.reps).toHaveLength(20);
    expect(result.skipped).toHaveLength(9);
  });
  it('一覧の自身の値は直接、関連ツールの値は共通', () => {
    const files = fixture(30);
    const data = (own: string, related: string) => `const CATS = ['a'];
const LIST = [${Array.from({ length: 30 }, (_, i) => `{ id: 'p${String(i).padStart(2, '0')}', c: 'a', t: '${i === 29 ? own : 't'}', d: 'd', ic: 'ic', r: ${i === 29 ? related : '[]'}, k: 'k' }`).join(',')}];
export const TOOLS = LIST;`;
    const base = tree({ ...files, 'src/data/tools.ts': data('old', '[]') });
    const full = new Map<string, Need>(
      Array.from({ length: 30 }, (_, i) => [
        `p${String(i).padStart(2, '0')}`,
        { units: { normal: 'n' }, widths: [], why: { normal: ['src/data/tools.ts'], menu: [] } },
      ]),
    );
    const related = tree({ ...files, 'src/data/tools.ts': data('old', "['p01']") });
    expect(narrowScope(base, related, full).skipped).toHaveLength(10);
    const own = tree({ ...files, 'src/data/tools.ts': data('new', "['p01']") });
    const result = narrowScope(base, own, full);
    expect(result.scope.has('p29')).toBe(true);
    expect(result.skipped).toHaveLength(9);
  });
  it('全ページの記録を照合でき、代表が変われば足りないページだけを追加する', () => {
    const files = fixture(30),
      base = tree(files),
      head = tree({ ...files, 'src/components/shared.ts': 'export const x = 2;' });
    const selected = selectScope(base, head),
      all = selectScope(base, head, {}, true);
    const summary = representativeSummary(selected);
    expect(summary).toContain('代表 20 ページ');
    expect(all.scope.size).toBe(30);
    const unchanged = selectScope(base, base, {}, true);
    expect(unchanged.scope.get('p00')?.why).toEqual({ normal: [], menu: [] });
    expect(verify(selected.scope, formatBlock(all.scope, 'commit')).ok).toBe(true);
    const block = formatBlock(selected.scope, 'commit', summary);
    expect(block).toContain(summary);
    expect(parseBlock(block)).toEqual(parseBlock(formatBlock(selected.scope, 'commit')));
    const previous = parseBlock(block);
    if (!previous) throw new Error('記録がない');
    const added = selected.skipped[0] as string;
    const changed = new Map(selected.scope);
    changed.delete(selected.reps[0] as string);
    const addedNeed = all.scope.get(added);
    if (!addedNeed) throw new Error('ページがない');
    changed.set(added, addedNeed);
    const pending = unmet(changed, [previous]);
    expect([...pending.keys()]).toEqual([added]);
    expect(verify(changed, block).ok).toBe(false);
    expect(verify(changed, formatBlock(new Map([...selected.scope, ...pending]), 'next')).ok).toBe(true);
  });
  it('新しいページと直接変更が共通部品の変更と重なっても残る', () => {
    const files = fixture(30),
      base = tree(files);
    const head = tree({
      ...files,
      'src/components/shared.ts': "export const x = 2; export const unit = 'bps';",
      'src/pages/p29.astro': `${files['src/pages/p29.astro']}<p>変更</p>`,
      'src/pages/new.astro': "---\nimport { unit } from '../components/shared';\n---\n{unit}",
    });
    const full = scopeOf(base, head),
      selected = narrowScope(base, head, full);
    expect(selected.scope.has('new')).toBe(true);
    expect(selected.scope.has('p29')).toBe(true);
    expect(selected.reps).toHaveLength(20);
    expect(selected.skipped).toHaveLength(9);
  });
});
