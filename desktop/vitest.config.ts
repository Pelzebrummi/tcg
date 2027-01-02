import { defineConfig } from 'vitest/config';

// Apart from the other tests, so that nothing in here can hold up the image for the servers.
export default defineConfig({
  test: { root: import.meta.dirname, environment: 'node', include: ['**/*.test.ts'] },
});
