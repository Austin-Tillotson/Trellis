import { CfnOutput, Duration, Stack, type StackProps } from 'aws-cdk-lib';
import type { IUserPool } from 'aws-cdk-lib/aws-cognito';
import { InvocationType, Trigger } from 'aws-cdk-lib/triggers';
import type { Construct } from 'constructs';
import type { InfraConfig } from './config';
import { ApiFunction } from './constructs/api-function';

export type DataStackProps = StackProps & {
  readonly config: InfraConfig;
  /** The demo user pool, which the seed keeps in step with the database. */
  readonly userPool: IUserPool;
};

/**
 * Everything that touches the Neon database except the API itself. The database lives in Neon,
 * outside AWS, so tearing this stack down can never delete data.
 *
 * - **Migrate Lambda:** runs automatically during deploys (a CDK Trigger) using the direct URL.
 * - **Seed Lambda:** reloads the demo data, then creates or resets the Cognito demo users. Invoked
 *   by hand only, never automatically.
 *
 * Each function may read only the SSM parameters it needs. The values are read at runtime, so
 * they never appear in the template, CDK output or Lambda environment.
 */
export class DataStack extends Stack {
  /** The seed function, so the reseed workflow (1.8) can be allowed to invoke it. */
  readonly seedFunction: ApiFunction;

  constructor(scope: Construct, id: string, props: DataStackProps) {
    super(scope, id, props);
    const { config } = props;

    const migrate = new ApiFunction(this, 'MigrateFunction', {
      config,
      entry: 'lambda/migrate.ts',
      description: 'Applies pending database migrations (runs during deploys)',
      timeout: Duration.minutes(2),
      environment: { DATABASE_URL_DIRECT_PARAM: config.database.directUrlParam },
      bundledFiles: [{ from: 'db/migrations', to: 'migrations' }],
    });
    migrate.grantReadParameter(config.database.directUrlParam);

    // Runs the migrate function as part of the deploy, and again whenever its bundle changes
    // (any new migration file changes it). If a migration fails, the deploy fails.
    new Trigger(this, 'RunMigrations', {
      handler: migrate,
      invocationType: InvocationType.REQUEST_RESPONSE,
      timeout: Duration.minutes(3),
    });

    this.seedFunction = new ApiFunction(this, 'SeedFunction', {
      config,
      entry: 'lambda/seed.ts',
      functionName: config.seedFunctionName,
      description: 'Wipes and reloads the demo data and demo users (invoke by hand)',
      timeout: Duration.minutes(1),
      environment: {
        DATABASE_URL_PARAM: config.database.pooledUrlParam,
        COGNITO_USER_POOL_ID: props.userPool.userPoolId,
        DEMO_PASSWORD_PARAM: config.auth.demoPasswordParam,
      },
    });
    this.seedFunction.grantReadParameter(config.database.pooledUrlParam);
    this.seedFunction.grantReadParameter(config.auth.demoPasswordParam);
    props.userPool.grant(
      this.seedFunction,
      'cognito-idp:AdminCreateUser',
      'cognito-idp:AdminSetUserPassword',
    );

    new CfnOutput(this, 'SeedFunctionName', {
      value: this.seedFunction.functionName,
      description: 'Invoke this to reload the demo data',
    });
  }
}
