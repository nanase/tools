import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { describe, expect, it } from 'vitest';
import { BASE, ORIGIN } from '../../src/data/redirects';

/* 共有のメニューが見せる題・URL・画像は、head の <title>・canonical・og:image と同じ値になる。
   作る所が ShareMenu.astro と SiteLayout.astro に分かれているので、描いた HTML で突き合わせる */
const PAGES = import.meta.glob<{ default: AstroComponentFactory }>('../../src/pages/{halo,laplace}.astro');

describe('見出しの共有とリセット', () => {
  it.each(Object.entries(PAGES))('%s の題・URL・画像が head と合う', async (path, load) => {
    const id = path.replace(/^.*\/|\.astro$/g, '');
    const container = await AstroContainer.create({ astroConfig: { site: ORIGIN, base: BASE } });
    const html = await container.renderToString((await load()).default, {
      request: new Request(`${ORIGIN}${BASE.replace(/\/$/, '')}/${id}/`),
    });
    const get = (re: RegExp) => html.match(re)?.[1];
    const title = get(/<title>([^<]+)</),
      url = get(/rel="canonical" href="([^"]+)"/),
      image = get(/property="og:image" content="([^"]+)"/);
    expect(title).toBeTruthy();
    expect(url).toContain(`/${id}/`);
    expect(get(/data-title="([^"]+)"/)).toBe(title);
    expect(get(/data-url="([^"]+)"/)).toBe(url);
    expect(new URL(get(/class="shr-pv">\s*<img src="([^"]+)"/) ?? '', ORIGIN).href).toBe(image);
  });

  it('リセットの確認は、保存する設定があるページだけに出す', async () => {
    const container = await AstroContainer.create({ astroConfig: { site: ORIGIN, base: BASE } });
    for (const [path, load] of Object.entries(PAGES)) {
      const html = await container.renderToString((await load()).default);
      const n = path.endsWith('/laplace.astro') ? 0 : 1;
      expect(html.split('popovertarget="rstq"').length - 1, path).toBe(n);
      expect(html.split('id="rstq" popover="auto"').length - 1, path).toBe(n);
    }
  });
});
