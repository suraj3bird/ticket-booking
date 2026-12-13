import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/helpers/global-setup.ts'],
    // All test files share one Postgres container, so run them one at a time.
    fileParallelism: false,
    hookTimeout: 30_000,
  },
});
