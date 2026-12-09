import { getViteConfig } from 'astro/config';

/* ページを Astro の container API で描いて確かめるテスト（test/pages/）。.astro を読むので、Astro の Vite の設定で動かす。
   ほかのテストは vitest.config.ts の unit で動かす */
export default getViteConfig({
  test: {
    name: 'pages',
    include: ['test/pages/**/*.test.ts'],
    /* 独自の matcher を unit と同じく登録する */
    setupFiles: ['test/helpers/setup.ts'],
    /* 全ページを描くのに数秒かかる */
    testTimeout: 120000,
    hookTimeout: 120000,
  },
});
