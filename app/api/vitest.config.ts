import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./src/test/global-setup.ts'],
    setupFiles: ['./src/test/setup.ts'],
    // One file at a time: the seed tests truncate and reload the demo data that other files read,
    // and TRUNCATE isn't safe alongside concurrent readers. The suite is small, so it costs little.
    fileParallelism: false,
    // ...and all of them in one reused worker process (IMP-073). On Windows with Node 24.15.0, a
    // freshly forked worker sometimes died on startup with exit 3221226505 (0xC0000409, a native
    // fail-fast) before its file ran, failing `npm test` with no test failing. A fresh fork per
    // file meant ~65 starts a run; this is one, which makes it rarer but doesn't stop it (still
    // about 1 run in 6, so IMP-073 is Accepted for now). The cause looks like Node itself:
    // nodejs/node#62991 reports intermittent native crashes in 24.15.0 on Windows, not in
    // 24.14.1. Rerun when it happens; a Node version without the bug is the fix. Files share the process, not their state: setup.ts closes the shared pool
    // after each file, the race tests close their own pools, every vi.spyOn is put back after its
    // test (restoreMocks, below), and only context.test.ts mocks a module, with a pass-through
    // spy. The threads pool was tried too: one run aborted the whole process mid-suite.
    isolate: false,
    maxWorkers: 1,
    // A spy left on a shared object (console.error, say) would carry into every later file.
    restoreMocks: true,
  },
});
