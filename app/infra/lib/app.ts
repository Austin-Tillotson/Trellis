import { App, Tags } from 'aws-cdk-lib';
import { AccountStack } from './account-stack';
import { ApiStack } from './api-stack';
import { AuthStack } from './auth-stack';
import type { InfraConfig } from './config';
import { DataStack } from './data-stack';
import { WebStack } from './web-stack';

/**
 * Creates the CDK app with every Trellis stack. Kept separate from `bin/trellis.ts` so tests can
 * build the same app with a fixed config.
 *
 * Deploy order is set by dependencies: `AuthStack` first (the others use its user pool), then
 * `DataStack` (which runs migrations) before `ApiStack`, so new API code never meets an old
 * database schema, and `ApiStack` before `WebStack`, which needs the API's address.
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
    config,
  };

  new AccountStack(app, 'AccountStack', {
    ...common,
    stackName: `${config.project}-account`,
    description: 'Trellis account: monthly cost budget and the GitHub Actions deploy role',
  });

  const auth = new AuthStack(app, 'AuthStack', {
    ...common,
    stackName: `${config.project}-auth`,
    description: 'Trellis demo sign-in: Cognito user pool and app client',
  });

  const data = new DataStack(app, 'DataStack', {
    ...common,
    stackName: `${config.project}-data`,
    description: 'Trellis database access: migrate (on deploy) and seed Lambdas for Neon',
    userPool: auth.userPool,
  });

  const api = new ApiStack(app, 'ApiStack', {
    ...common,
    stackName: `${config.project}-api`,
    description: 'Trellis API: HTTP API, GraphQL and demo sign-in Lambdas',
    userPool: auth.userPool,
    userPoolClient: auth.userPoolClient,
  });
  api.addStackDependency(data, 'migrations run before new API code goes live');

  new WebStack(app, 'WebStack', {
    ...common,
    stackName: `${config.project}-web`,
    description: 'Trellis website: S3 and CloudFront, with /api/* routed to the API',
    apiDomain: api.apiDomain,
  });

  Tags.of(app).add('project', config.project);
  return app;
}
