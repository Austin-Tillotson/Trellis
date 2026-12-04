// CDK entry point (see cdk.json). Instantiates every Trellis stack.
import { existsSync } from 'node:fs';
import { buildApp } from '../lib/app';
import { loadConfig } from '../lib/config';

// Pick up TRELLIS_ALERT_EMAIL from the git-ignored repo-root .env, if there is one.
const rootEnv = new URL('../../../.env', import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

buildApp(loadConfig()).synth();
