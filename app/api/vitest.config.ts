import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./src/test/global-setup.ts'],
    setupFiles: ['./src/test/setup.ts'],
    // One file at a time: the seed tests truncate and reload the demo data that other files read,
    // and TRUNCATE isn't safe alongside concurrent readers. The suite is small, so it costs little.
    fileParallelism: false,
  },
});
