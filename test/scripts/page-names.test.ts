import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uncovered } from '../../scripts/audio-pages';
import { pageNames, pageSlug, pagesIn } from '../../scripts/lib/page-names';

/** 下の階層のページを持つ、仮の src/pages */
const FILES: Record<string, string> = {
  'index.astro': '<p>トップ</p>',
  'a.astro': '<p>a</p>',
  'a/old.astro': "<script>import './play.js';</script>",
  'a/play.js': 'new AudioContext();',
  'a/data/[x].json.ts': 'export const GET = () => 1;',
  'menu.json.ts': 'export const GET = () => 1;',
};
let dir = '';
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'page-names-'));
  for (const [f, text] of Object.entries(FILES)) {
    mkdirSync(join(dir, f, '..'), { recursive: true });
    writeFileSync(join(dir, f), text);
  }
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('ページの名前', () => {
  it('下の階層のページも集め、ページでない出力は集めない', () => {
    expect(pageNames(Object.keys(FILES))).toEqual(['a', 'a/old', 'index']);
    expect(pagesIn(dir)).toEqual(['a', 'a/old', 'index']);
  });

  it('作業ツリーの直下のページをすべて含む', () => {
    const top = Object.keys(import.meta.glob('../../src/pages/*.astro')).map((f) => f.slice(16, -'.astro'.length));
    expect(top.length).toBeGreaterThan(180);
    expect(pagesIn()).toEqual(expect.arrayContaining(top));
  });

  it('ファイル名の形は / を含まず、ほかのページと重ならない。下の階層のないページの名前は変わらない', () => {
    expect(pageSlug('a/old')).toBe('a_old');
    const pages = pagesIn();
    for (const p of pages) expect(p).toMatch(/^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/);
    for (const p of pages.filter((x) => !x.includes('/'))) expect(pageSlug(p)).toBe(p);
    const all = [...pages, 'piano/versions', 'piano-versions'];
    expect(new Set(all.map(pageSlug)).size).toBe(new Set(all).size);
  });
});

describe('音の場面のないページ', () => {
  it('下の階層のページも調べ、場面があれば出さない', () => {
    expect(uncovered([], (s) => s, dir).map(([p]) => p)).toEqual(['a/old']);
    expect(uncovered(['old'], () => 'a/old', dir)).toEqual([]);
  });
});
