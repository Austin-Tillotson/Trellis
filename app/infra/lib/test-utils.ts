// Helpers for the infrastructure tests: synthesize the real app with a fixed config.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { App } from 'aws-cdk-lib';
import type { CloudFormationStackArtifact } from 'aws-cdk-lib/cx-api';
import { Template } from 'aws-cdk-lib/assertions';
import { buildApp } from './app';
import { loadConfig, type InfraConfig } from './config';

// The same feature flags as `cdk synth`, so tests see what will actually deploy.
const { context } = JSON.parse(readFileSync(new URL('../cdk.json', import.meta.url), 'utf8')) as {
  context: Record<string, unknown>;
};

/** A stand-in web build, so tests don't depend on `npm run build` having run. */
function fakeWebDist(): string {
  const dir = mkdtempSync(join(tmpdir(), 'trellis-web-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Trellis</title>');
  writeFileSync(join(dir, 'assets', 'index-abc123.js'), 'console.log("hi")');
  return dir;
}

const base = loadConfig({
  TRELLIS_ALERT_EMAIL: 'alerts@example.com',
  CDK_DEFAULT_ACCOUNT: '123456789012',
});

export const testConfig: InfraConfig = {
  ...base,
  paths: { ...base.paths, webDist: fakeWebDist() },
};

let assembly: ReturnType<App['synth']> | undefined;

/**
 * Synthesizes the whole app once and returns one stack's artifact. Lambda bundling is skipped
 * (it's slow and covered by `cdk synth`), so code assets are placeholders.
 *
 * @param stackName - The CloudFormation stack name, e.g. `trellis-api`.
 */
export function synthStack(stackName: string): CloudFormationStackArtifact {
  assembly ??= buildApp(
    testConfig,
    new App({ context: { ...context, 'aws:cdk:bundling-stacks': [] } }),
  ).synth();
  return assembly.getStackByName(stackName);
}

/** The CloudFormation template of one stack, ready for assertions. */
export function templateOf(stackName: string): Template {
  return Template.fromJSON(synthStack(stackName).template as Record<string, unknown>);
}

/** Every stack name in the app. */
export const STACK_NAMES = [
  'trellis-account',
  'trellis-auth',
  'trellis-data',
  'trellis-api',
  'trellis-web',
];
