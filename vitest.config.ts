import { configDefaults, defineConfig } from 'vitest/config';
import { WeightedSequencer } from './scripts/vitest-sequencer';

export default defineConfig({
  /* @lib/・@components/ は tsconfig.json の paths から解決する */
  resolve: { tsconfigPaths: true },
  test: {
    /* 独自の matcher（toBeCloseToArray）を登録する */
    sequence: { sequencer: WeightedSequencer },
    setupFiles: ['test/helpers/setup.ts'],
    /* 計算の重いテストは、全体を並列に動かすと既定の 5 秒を超えることがある */
    testTimeout: 30000,
    /* カバレッジは bun run coverage のときだけ測る。bun run test は測らない */
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['text-summary', 'json-summary', 'html'],
      reportsDirectory: 'coverage',
    },
    /* ページを描くテスト（test/pages/）だけは .astro を読むので、Astro の Vite の設定で動かす（vitest.pages.config.ts） */
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['test/**/*.test.ts'], exclude: [...configDefaults.exclude, 'test/pages/**'] },
      },
      'vitest.pages.config.ts',
    ],
  },
});
