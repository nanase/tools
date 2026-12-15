import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { breakpoints } from '../../scripts/postcss-breakpoints';
import { darkTheme } from '../../scripts/postcss-dark-theme';
import { scopeSelector, toolOf, toolScope } from '../../scripts/postcss-tool-scope';

const PAGE = '/repo/src/tools/piano/style.css';
const run = (css: string, from = PAGE) => postcss([toolScope()]).process(css, { from }).css;
const S = ':where([data-tool="piano"])';

describe('ページの CSS を main の中だけに効かせる', () => {
  it('セレクタの頭に範囲を足す', () => {
    expect(run('.x .y{a:b}')).toBe(`${S} .x .y{a:b}`);
    expect(run('.x,button.y:hover>i{a:b}')).toBe(`${S} .x,${S} button.y:hover>i{a:b}`);
  });

  it('@media・@container の中も包み、@keyframes の中は触らない', () => {
    expect(run('@media (min-width:1000px){.x{a:b}}')).toBe(`@media (min-width:1000px){${S} .x{a:b}}`);
    expect(run('@container (min-width:400px){.x{a:b}}')).toBe(`@container (min-width:400px){${S} .x{a:b}}`);
    expect(run('@keyframes k{from{a:b}50%{a:c}}')).toBe('@keyframes k{from{a:b}50%{a:c}}');
  });

  it('規則の入れ子はビルドを止める', () => {
    expect(() => run('.x{.y{a:b}}')).toThrow(/入れ子/);
    expect(() => run('.p-box{body:has(&) footer{display:none}}')).toThrow(/入れ子/);
    expect(() => run('.x{@media (min-width:1px){.y{a:b}}}')).toThrow(/入れ子/);
    expect(run('.x{@media (min-width:1px){a:b}}')).toBe(`${S} .x{@media (min-width:1px){a:b}}`);
  });

  it('ルート要素そのものへの規則は包まない', () => {
    expect(run(':root{--a:1}')).toBe(':root{--a:1}');
    expect(run('html:has(#lap){a:b}')).toBe('html:has(#lap){a:b}');
    expect(run(':root:not([data-theme="light"]){--a:1}')).toBe(':root:not([data-theme="light"]){--a:1}');
  });

  it('頭が :root・html・body なら、その後ろに範囲を差し込む', () => {
    expect(run(':root:not([data-theme="dark"]) .x .y{a:b}')).toBe(`:root:not([data-theme="dark"]) ${S} .x .y{a:b}`);
    expect(run('html[data-fs] .x{a:b}')).toBe(`html[data-fs] ${S} .x{a:b}`);
    expect(run('body .x{a:b}')).toBe(`body ${S} .x{a:b}`);
  });

  it('属性の中の空白や結合子の文字で、頭の複合を切らない', () => {
    expect(scopeSelector(':root:not([data-theme="a b"]) .x', 'p')).toBe(
      ':root:not([data-theme="a b"]) :where([data-tool="p"]) .x',
    );
    expect(scopeSelector(':root:is(:not([data-x="a>b"])) .x', 'p')).toBe(
      ':root:is(:not([data-x="a>b"])) :where([data-tool="p"]) .x',
    );
  });

  it(':root・html を含むだけの別の名前は、ルート要素と見なさない', () => {
    expect(scopeSelector('.html .x', 'p')).toBe(':where([data-tool="p"]) .html .x');
    expect(scopeSelector('html-x .y', 'p')).toBe(':where([data-tool="p"]) html-x .y');
  });

  it('頭から続く :root・html・body は残し、その後ろに範囲を差し込む', () => {
    expect(run('html body .x{a:b}')).toBe(`html body ${S} .x{a:b}`);
    expect(run('html body{a:b}')).toBe('html body{a:b}');
  });

  it('ルート要素の直後の子・兄弟の結合子、main そのもの、:root の外の [data-theme] はビルドを止める', () => {
    expect(() => run(':root>body{a:b}')).toThrow(/結合子/);
    expect(() => run('html + .x{a:b}')).toThrow(/結合子/);
    expect(() => run('main .x{a:b}')).toThrow(/main/);
    expect(() => run('body main.wrap .x{a:b}')).toThrow(/main/);
    expect(() => run('body .wrap main .x{a:b}')).toThrow(/main/);
    expect(() => run('[data-tool="x"] .x{a:b}')).toThrow(/main/);
    expect(() => run('[data-theme="dark"] .x{a:b}')).toThrow(/:root\[data-theme/);
    expect(() => run('.x [data-theme=dark] .y{a:b}')).toThrow(/:root\[data-theme/);
    expect(() => run('body[data-theme="dark"] .x{a:b}')).toThrow(/:root\[data-theme/);
    expect(run('html[data-theme="dark"] .x{a:b}')).toBe(`html[data-theme="dark"] ${S} .x{a:b}`);
  });

  it('data-theme に似た属性や、引用符の中の文字ではビルドを止めない', () => {
    expect(run('.x[data-theme-name]{a:b}')).toBe(`${S} .x[data-theme-name]{a:b}`);
    expect(run('.x[data-label="[data-theme]"]{a:b}')).toBe(`${S} .x[data-label="[data-theme]"]{a:b}`);
  });

  it('セレクタの中のコメントは消し、範囲をコメントの中へ差し込まない', () => {
    expect(run('body/* note */.active .x{a:b}')).toBe(`body.active ${S} .x{a:b}`);
    expect(run('.x[title="/* a */"]{a:b}')).toBe(`${S} .x[title="/* a */"]{a:b}`);
  });

  it('ルート要素への規則の中の入れ子は、包めないのでビルドを止める', () => {
    expect(() => run(':root{.x{a:b}}')).toThrow(/入れ子/);
    expect(() => run('body{footer{display:none}}')).toThrow(/入れ子/);
  });

  it('エスケープした空白や結合子の文字で、複合を切らない', () => {
    expect(scopeSelector('html .a\\>b .x', 'p')).toBe('html :where([data-tool="p"]) .a\\>b .x');
    expect(scopeSelector('.\\31 0 .x', 'p')).toBe(':where([data-tool="p"]) .\\31 0 .x');
  });

  it('@import で読み込んだ規則は、元のファイルで判定する', () => {
    const page = postcss.parse('.x{a:b}', { from: PAGE });
    const shared = postcss.parse('.prow{a:b}', { from: '/repo/src/styles/site.css' });
    page.prepend(shared.nodes);
    expect(
      postcss([toolScope()])
        .process(page, { from: PAGE })
        .css.replace(/\s+(?=:where)/, ''),
    ).toBe(`.prow{a:b}${S} .x{a:b}`);
  });

  it('ページの CSS でなければ触らない', () => {
    for (const from of ['/repo/src/styles/site.css', '/repo/src/lib/ui/date-picker.css', '/repo/src/tools/x.css'])
      expect(run('.x{a:b}', from)).toBe('.x{a:b}');
  });

  it('パスからページの id を取る', () => {
    expect(toolOf('/repo/src/tools/fm-synth/style.css')).toBe('fm-synth');
    expect(toolOf('C:\\repo\\src\\tools\\fm-synth\\style.css')).toBe('fm-synth');
    expect(toolOf('/repo/src/tools/fm-synth/style.css?direct')).toBe('fm-synth');
    expect(toolOf('/repo/src/tools/fm-synth/sub/style.css')).toBe('fm-synth');
    expect(toolOf('/repo/src/tools/style.css')).toBeNull();
    expect(toolOf(undefined)).toBeNull();
  });

  it('darkTheme が広げた配色の条件の後ろに範囲を差し込む', () => {
    const css = postcss([darkTheme(), breakpoints(), toolScope()]).process(
      '@media (--dark){:root{--a:#000}.x{fill:#fff}}@media (--pc){.y{a:b}}',
      { from: PAGE },
    ).css;
    expect(css).toBe(
      `@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--a:#000}:root:not([data-theme="light"]) ${S} .x{fill:#fff}}` +
        `:root[data-theme="dark"]{--a:#000}:root[data-theme="dark"] ${S} .x{fill:#fff}` +
        `@media (min-width:1000px){${S} .y{a:b}}`,
    );
  });
});
