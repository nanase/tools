import { describe, expect, it } from 'vitest';
import { addModulePreloads, preloadPaths, staticImports } from '../../scripts/module-preload';

/** URL のパスからコードを返す読み取り（表にないものは読めない） */
const reader = (files: Record<string, string>) => (path: string) => files[path] ?? null;

describe('staticImports', () => {
  it('import と export の from を拾う', () => {
    const code = 'import{a as e}from"./a.js";import b from"./b.js";export{c}from"./c.js";import"./d.js";';
    expect(staticImports(code)).toEqual(['./a.js', './b.js', './c.js', './d.js']);
  });

  it('動的 import と、./ で始まらない先は拾わない', () => {
    const code = 'const m=import("./x.js");import{a}from"https://e.test/y.js";import{b}from"/z.js";';
    expect(staticImports(code)).toEqual([]);
  });

  it('import を含む名前や文字列の途中には反応しない', () => {
    expect(staticImports('const reimport="./x.js";$import"./y.js";a.import"./z.js";')).toEqual([]);
  });
});

describe('preloadPaths', () => {
  const files = {
    '/t/_astro/page.js': 'import{a}from"./a.js";import{b}from"./b.js";',
    '/t/_astro/a.js': 'import{c}from"./c.js";export const a=1;',
    '/t/_astro/b.js': 'import{c}from"./c.js";export const b=1;',
    '/t/_astro/c.js': 'import{a}from"./a.js";export const c=1;',
  };

  it('静的 import を幅優先でたどり、重複を省く', () => {
    expect(preloadPaths(['/t/_astro/page.js'], reader(files))).toEqual([
      '/t/_astro/a.js',
      '/t/_astro/b.js',
      '/t/_astro/c.js',
    ]);
  });

  it('入口が互いを読んでいても、入口自身は含めない', () => {
    const f = { '/t/_astro/x.js': 'import"./y.js";', '/t/_astro/y.js': 'import"./x.js";' };
    expect(preloadPaths(['/t/_astro/x.js', '/t/_astro/y.js'], reader(f))).toEqual([]);
  });

  it('読めないファイルは足さない', () => {
    const f = { '/t/_astro/x.js': 'import"./gone.js";import"./y.js";', '/t/_astro/y.js': '' };
    expect(preloadPaths(['/t/_astro/x.js'], reader(f))).toEqual(['/t/_astro/y.js']);
  });
});

describe('addModulePreloads', () => {
  const files = {
    '/t/_astro/page.js': 'import{a}from"./a.js";',
    '/t/_astro/a.js': 'import{b}from"./b.js";',
    '/t/_astro/b.js': 'export const b=1;',
  };
  const html =
    '<html><head><title>x</title></head><body><script type="module" src="/t/_astro/page.js"></script></body></html>';

  it('</head> の前へ、入口以外の静的 import の先を足す', () => {
    expect(addModulePreloads(html, reader(files))).toBe(
      '<html><head><title>x</title>' +
        '<link rel="modulepreload" href="/t/_astro/a.js"><link rel="modulepreload" href="/t/_astro/b.js">' +
        '</head><body><script type="module" src="/t/_astro/page.js"></script></body></html>',
    );
  });

  it('二度かけても同じ結果になる', () => {
    const once = addModulePreloads(html, reader(files));
    expect(addModulePreloads(once, reader(files))).toBe(once);
  });

  it('すでにある modulepreload は足さない', () => {
    const h = html.replace('</head>', '<link rel="modulepreload" href="/t/_astro/a.js"></head>');
    expect(addModulePreloads(h, reader(files))).toContain(
      '<link rel="modulepreload" href="/t/_astro/a.js"><link rel="modulepreload" href="/t/_astro/b.js"></head>',
    );
  });

  it('スクリプトのないページや、足す先のないページはそのまま返す', () => {
    const none = '<html><head></head><body>転送</body></html>';
    expect(addModulePreloads(none, reader(files))).toBe(none);
    const noHead = '<script type="module" src="/t/_astro/page.js"></script>';
    expect(addModulePreloads(noHead, reader(files))).toBe(noHead);
  });
});
