import { describe, expect, it } from 'vitest';
import { cssBlock, readSrc } from './helpers/css';

describe('走行の表示（.drv）は狭い画面で 2 列に組む', () => {
  /* 4 列（auto auto 1fr 1fr）はパネルが 329px 必要で、画面の幅 409px 未満では文書が 369px へあふれる（320px・360px）。375px・390px ではパネルの外へ出る */
  const css = readSrc('tools/engine/style.css');
  const narrow = cssBlock(css, '@media (--max-420)');
  it('幅 420px 以下で 2 列にし、燃料と燃費の列の指定を外す', () => {
    expect(narrow).not.toBeNull();
    expect(narrow).toMatch(/\.drv\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
    expect(narrow).toMatch(/\.drv-fu,\.drv-fe\{grid-column:auto\}/);
  });
  it('4 列の指定の後に書く（同じ重みなので、後のものが勝つ）', () => {
    expect(css.indexOf('@media (--max-420)')).toBeGreaterThan(css.indexOf('.drv-fu{grid-column:3}'));
  });
});
