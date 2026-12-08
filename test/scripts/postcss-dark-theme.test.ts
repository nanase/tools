import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { darkTheme, withRoot } from '../../scripts/postcss-dark-theme';

const run = (css: string) => postcss([darkTheme()]).process(css, { from: undefined }).css;

const AUTO = ':root:not([data-theme="light"])';
const FORCED = ':root[data-theme="dark"]';

describe('withRoot', () => {
  it(':root だけなら :root の直後に条件を足す', () => {
    expect(withRoot(':root', '[x]')).toBe(':root[x]');
    expect(withRoot(':root:has(.a)', '[x]')).toBe(':root[x]:has(.a)');
    expect(withRoot(':root .a', '[x]')).toBe(':root[x] .a');
  });

  it(':root で始まらなければ :root を子孫の頭に足す', () => {
    expect(withRoot('.a .b', '[x]')).toBe(':root[x] .a .b');
    expect(withRoot('  .a>b  ', '[x]')).toBe(':root[x] .a>b');
    expect(withRoot(':root-x', '[x]')).toBe(':root[x] :root-x');
  });
});

describe('@media (--dark) を広げる', () => {
  it(':root の変数は @media の中と、固定の規則の 2 つになる', () => {
    expect(run('@media (--dark){:root{--a:#000;--b:var(--c)}}')).toBe(
      `@media (prefers-color-scheme:dark){${AUTO}{--a:#000;--b:var(--c)}}${FORCED}{--a:#000;--b:var(--c)}`,
    );
  });

  it('子孫のセレクタは頭に :root と条件を足す', () => {
    expect(run('@media (--dark){.x .y{fill:#fff}}')).toBe(
      `@media (prefers-color-scheme:dark){${AUTO} .x .y{fill:#fff}}${FORCED} .x .y{fill:#fff}`,
    );
  });

  it('複数のセレクタは 1 つずつ条件を足す', () => {
    expect(run('@media (--dark){.a,.b:is(.c,.d){fill:red}}')).toBe(
      `@media (prefers-color-scheme:dark){${AUTO} .a,${AUTO} .b:is(.c,.d){fill:red}}${FORCED} .a,${FORCED} .b:is(.c,.d){fill:red}`,
    );
  });

  it('複数の規則は、固定の規則を @media の直後に元の順で置く', () => {
    expect(run('.p{}@media (--dark){.a{color:red}.b{color:blue}}.q{}')).toBe(
      `.p{}@media (prefers-color-scheme:dark){${AUTO} .a{color:red}${AUTO} .b{color:blue}}${FORCED} .a{color:red}${FORCED} .b{color:blue}.q{}`,
    );
  });

  it('コメントは @media の中に残し、規則の中のコメントは両方に写す', () => {
    expect(run('@media (--dark){/* 外 */.a{/* 中 */color:red}}')).toBe(
      `@media (prefers-color-scheme:dark){/* 外 */${AUTO} .a{/* 中 */color:red}}${FORCED} .a{/* 中 */color:red}`,
    );
  });

  it('!important を保つ', () => {
    expect(run('@media (--dark){.a{color:red!important}}')).toBe(
      `@media (prefers-color-scheme:dark){${AUTO} .a{color:red!important}}${FORCED} .a{color:red!important}`,
    );
  });

  it('ほかの @media の中なら、固定の規則もその中に置く', () => {
    expect(run('@media (min-width:1000px){@media (--dark){.a{color:red}}}')).toBe(
      `@media (min-width:1000px){@media (prefers-color-scheme:dark){${AUTO} .a{color:red}}${FORCED} .a{color:red}}`,
    );
  });

  it('--dark で始まるほかの名前は触らない', () => {
    const css = '@media (--dark-mode){.a{color:red}}';
    expect(run(css)).toBe(css);
  });

  it('html- で始まる名前や htmlx のような要素名はセレクタとして通す', () => {
    expect(run('@media (--dark){.html .b,htmlx{color:red}}')).toBe(
      `@media (prefers-color-scheme:dark){${AUTO} .html .b,${AUTO} htmlx{color:red}}${FORCED} .html .b,${FORCED} htmlx{color:red}`,
    );
  });

  it('prefers-color-scheme と直接書いた規則は触らない', () => {
    const css = `@media (prefers-color-scheme:dark){${AUTO} .a{fill:red}}:root:not([data-theme]) .b{}`;
    expect(run(css)).toBe(css);
  });
});

describe('使えない形はビルドを止める', () => {
  it.each([
    ['ほかの条件と組む', '@media (--dark) and (min-width:1px){.a{color:red}}'],
    ['中に @media', '@media (--dark){@media (min-width:1px){.a{color:red}}}'],
    ['中に宣言を直接', '@media (--dark){color:red}'],
    ['規則の中に入れ子の規則', '@media (--dark){.a{color:red;.b{color:blue}}}'],
    ['規則の中に入れ子', '.a{@media (--dark){color:red}}'],
    ['規則の中の at-rule の中に入れ子', '.a{@supports (color:red){@media (--dark){.b{color:red}}}}'],
    ['& を含むセレクタ', '@media (--dark){& .b{color:red}}'],
    ['html で始まるセレクタ', '@media (--dark){html .b{color:red}}'],
    ['書き換え前の data-theme が残ったセレクタ', '@media (--dark){:root:not([data-theme="light"]) .b{color:red}}'],
  ])('%s', (_, css) => {
    expect(() => run(css)).toThrow(/--dark/);
  });
});
