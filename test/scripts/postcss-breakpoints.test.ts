import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { breakpoints } from '../../scripts/postcss-breakpoints';
import { darkTheme } from '../../scripts/postcss-dark-theme';
import { BREAKPOINTS } from '../../src/lib/ui/breakpoints';

const run = (css: string) => postcss([breakpoints()]).process(css, { from: undefined }).css;

describe('@media の名前を条件に置き換える', () => {
  it('1 つの名前を置き換える', () => {
    expect(run('@media (--pc){.x{display:grid}}')).toBe('@media (min-width:1000px){.x{display:grid}}');
  });

  it('カンマの並びと and の中の名前も置き換える', () => {
    expect(run('@media (--max-620),(--pc){.x{a:b}}')).toBe('@media (max-width:620px),(min-width:1000px){.x{a:b}}');
    expect(run('@media (--pc) and (prefers-reduced-motion:reduce){.x{a:b}}')).toBe(
      '@media (min-width:1000px) and (prefers-reduced-motion:reduce){.x{a:b}}',
    );
  });

  it('名前の前後の空白は許し、名前のない条件は変えない', () => {
    expect(run('@media ( --not-pc ){.x{a:b}}')).toBe('@media (max-width:999.98px){.x{a:b}}');
    expect(run('@media (max-width:759px),(max-aspect-ratio:1/1){.x{a:b}}')).toBe(
      '@media (max-width:759px),(max-aspect-ratio:1/1){.x{a:b}}',
    );
  });

  it('名前の否定は、条件の否定になる', () => {
    expect(run('@media not all and (--max-720){.x{a:b}}')).toBe('@media not all and (max-width:720px){.x{a:b}}');
  });

  it('入れ子の @media も置き換える', () => {
    expect(run('@media (--pc){@media (--max-620){.x{a:b}}}')).toBe(
      '@media (min-width:1000px){@media (max-width:620px){.x{a:b}}}',
    );
  });

  it('どの名前も、JS が読む表の条件に置き換える', () => {
    for (const [name, value] of Object.entries(BREAKPOINTS)) {
      expect(run(`@media (${name}){.x{a:b}}`)).toBe(`@media ${value}{.x{a:b}}`);
    }
  });

  it('表にない名前はビルドを止める', () => {
    expect(() => run('@media (--tablet){.x{a:b}}')).toThrow(/--tablet/);
  });

  it('--dark は触らない', () => {
    expect(run('@media (--dark){:root{--a:#000}}')).toBe('@media (--dark){:root{--a:#000}}');
  });

  it('darkTheme と続けて使うと、どちらの名前も残らない', () => {
    const css = postcss([darkTheme(), breakpoints()]).process(
      '@media (--pc){.a{b:c}}@media (--dark){:root{--a:#000}}',
      { from: undefined },
    ).css;
    expect(css).toContain('@media (min-width:1000px){.a{b:c}}');
    expect(css).toContain('@media (prefers-color-scheme:dark)');
    expect(css).not.toContain('--dark');
  });
});
