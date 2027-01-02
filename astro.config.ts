import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { devLifetime } from './scripts/dev-lifetime';
import { gallery } from './scripts/gallery';
import { modulePreload } from './scripts/module-preload';
import { breakpoints } from './scripts/postcss-breakpoints';
import { darkTheme } from './scripts/postcss-dark-theme';
import { toolScope } from './scripts/postcss-tool-scope';
import { BASE, ORIGIN } from './src/data/redirects';

export default defineConfig({
  site: ORIGIN,
  base: BASE,
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  /* サイトマップ（/sitemap-index.xml）。旧 URL の転送ページ（.html）・サイトの設定・過去のピアノの音のページは載せない。
     devLifetime は開発サーバが取り残されないよう、起動した端末が終わるか使われなくなったら止める。
     modulePreload はビルドの最後に、各ページの HTML へ静的 import の先の modulepreload を足す。
     gallery は部品の見本ページ（/parts/）を、開発サーバと TOOLS_GALLERY=1 のビルドのときだけ足す。サイトマップには載せない */
  integrations: [
    sitemap({
      filter: (page) =>
        !page.endsWith('.html') &&
        !['parts/', 'settings/', 'piano/versions/'].some((dir) => new URL(page).pathname.startsWith(`${BASE}${dir}`)),
    }),
    devLifetime(),
    modulePreload(),
    gallery(),
  ],
  /* 暗い配色の @media (--dark) を、OS の設定の規則と固定の規則の 2 つに広げる。ほかの PostCSS のプラグインより先に置く。
     @media の画面の幅の名前（--pc など）は、そのあとで条件に置き換える。
     toolScope はページの CSS（src/tools/<id>/）を、そのページの main（data-tool）の中だけに適用する。darkTheme の後に書き換える */
  vite: { css: { postcss: { plugins: [darkTheme(), breakpoints(), toolScope()] } } },
});
