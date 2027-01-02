import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it } from 'vitest';
import { BASE, ORIGIN } from '../../src/data/redirects';
import { TOOLS } from '../../src/data/tools';
import Versions from '../../src/pages/piano/versions.astro';
import Piano from '../../src/pages/piano.astro';
import { VERSIONS } from '../../src/tools/piano/history/versions';

/* 「ピアノの音の改良記録」は、一覧にも検索にも出さず、「ピアノ」のページからだけ開く */
describe('ピアノの音の改良記録', () => {
  let piano = '',
    page = '';
  beforeAll(async () => {
    const c = await AstroContainer.create({ astroConfig: { site: ORIGIN, base: BASE } }),
      draw = (p: typeof Piano, path: string) =>
        c.renderToString(p, { partial: false, request: new Request(`${ORIGIN}${BASE}${path}`) });
    piano = await draw(Piano, 'piano/');
    page = await draw(Versions, 'piano/versions/');
  });

  it('検索に出さず、共有の画像とメニューの現在地は「ピアノ」にする', () => {
    expect(page).toContain('<meta name="robots" content="noindex">');
    expect(page).toMatch(/<meta property="og:image" content="[^"]*\/og\/piano\.png">/);
    expect(page.match(/<a\b[^>]*aria-current="page"[^>]*>/g)?.every((a) => a.includes(`href="${BASE}piano/"`))).toBe(
      true,
    );
    expect(piano).not.toContain('noindex');
  });
  it('ツールの一覧に載せない', () => {
    expect(TOOLS.some((t) => String(t.id).includes('versions'))).toBe(false);
  });
  it('「ピアノ」のページの行から開き、バージョンの数を一覧に合わせる', () => {
    const row = /<a class="pno-old"[^>]*>.*?<\/a>/s.exec(piano)?.[0];
    expect(row).toContain(`href="${BASE}piano/versions/"`);
    expect(row).toContain(`過去の ${VERSIONS.length} つのバージョンを弾く`);
  });
});
