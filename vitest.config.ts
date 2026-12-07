import { defineConfig } from 'vitest/config';

export default defineConfig({
  /* @lib/・@components/ は tsconfig.json の paths から解決する */
  resolve: { tsconfigPaths: true },
  test: {
    include: ['test/**/*.test.ts'],
    /* 独自の matcher（toBeCloseToArray）を登録する */
    setupFiles: ['test/helpers/setup.ts'],
    /* 計算の重い試験は、全体を並列に動かすと既定の 5 秒を超えることがある */
    testTimeout: 30000,
    /* 網羅率は bun run coverage のときだけ測る。bun run test は測らない */
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['text-summary', 'json-summary', 'html'],
      reportsDirectory: 'coverage',
    },
  },
});
