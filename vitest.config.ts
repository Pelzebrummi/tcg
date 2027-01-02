import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'server',
          environment: 'node',
          include: ['src/{server,games,shared}/**/*.test.ts', 'tools/**/*.test.ts', 'desktop/**/*.test.ts'],
          globalSetup: ['src/server/testing-setup.ts'],
        },
      },
      {
        define: { __VERSION__: '"1.0.0"', __DATA_SHAPE__: '"shape of the tests"' },
        test: {
          name: 'web',
          environment: 'happy-dom',
          include: ['src/web/**/*.test.{ts,tsx}'],
          setupFiles: ['src/web/test-setup.ts'],
        },
      },
    ],
  },
});
