import { App, Tags } from 'aws-cdk-lib';
import { AccountStack } from './account-stack';
import type { InfraConfig } from './config';

/**
 * Creates the CDK app with every Trellis stack. Kept separate from `bin/trellis.ts` so tests can
 * build the same app with a fixed config.
 *
 * Everything is tagged `project=trellis`, so cost reports can be filtered by project. The tag is
 * set on each stack, which CloudFormation copies to every resource it creates, and also on every
 * construct, which covers resources CloudFormation doesn't tag from the stack.
 *
 * @param config - Deployment settings, usually from `loadConfig()`.
 * @param app - The CDK app to add stacks to; a fresh one by default.
 */
export function buildApp(config: InfraConfig, app: App = new App()): App {
  const common = {
    env: { account: config.account, region: config.region },
    tags: { project: config.project },
  };

  new AccountStack(app, 'AccountStack', {
    ...common,
    stackName: `${config.project}-account`,
    description: 'Trellis account safety rails: monthly cost budget',
    config,
  });

  Tags.of(app).add('project', config.project);
  return app;
}
