import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { devLifetime } from './scripts/dev-lifetime';
import { breakpoints } from './scripts/postcss-breakpoints';
import { darkTheme } from './scripts/postcss-dark-theme';
import { BASE, ORIGIN } from './src/data/redirects';

export default defineConfig({
  site: ORIGIN,
  base: BASE,
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  /* サイトマップ（/tools/sitemap-index.xml）。旧 URL の転送ページ（.html）は載せない。
     devLifetime は開発サーバが取り残されないよう、起動した端末が終わるか使われなくなったら止める */
  integrations: [sitemap({ filter: (page) => !page.endsWith('.html') }), devLifetime()],
  /* 暗い配色の @media (--dark) を、端末の設定の規則と固定の規則の 2 つに広げる。ほかの PostCSS のプラグインより先に置く。
     @media の画面の幅の名前（--pc など）は、そのあとで条件に置き換える */
  vite: { css: { postcss: { plugins: [darkTheme(), breakpoints()] } } },
});
