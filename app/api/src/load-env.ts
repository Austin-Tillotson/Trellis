// Loads the repo-root .env into process.env for local tools (dev server, scripts, tests).
// Import it first, before anything that reads config: ES modules run imports in order.
// Variables already set in the environment win. In Lambda there is no .env, so this does nothing.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));

if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}
