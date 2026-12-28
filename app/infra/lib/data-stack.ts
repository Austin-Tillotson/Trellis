import { CfnOutput, Duration, Stack, TimeZone, type StackProps } from 'aws-cdk-lib';
import type { IUserPool } from 'aws-cdk-lib/aws-cognito';
import { Schedule, ScheduleExpression, TimeWindow } from 'aws-cdk-lib/aws-scheduler';
import { LambdaInvoke } from 'aws-cdk-lib/aws-scheduler-targets';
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
 * - **Seed Lambda:** reloads the demo data, then creates or resets the Cognito demo users.
 * - **Nightly reset:** an EventBridge Scheduler schedule invokes the seed Lambda at the time in
 *   `config.demoReset`. Its role may only invoke that function. The reseed workflow still invokes
 *   it on demand.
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
      // Up to 5 minutes waiting for a reset in progress (the demo data lock), then the migration.
      timeout: Duration.minutes(7),
      environment: { DATABASE_URL_DIRECT_PARAM: config.database.directUrlParam },
      bundledFiles: [{ from: 'db/migrations', to: 'migrations' }],
    });
    migrate.grantReadParameter(config.database.directUrlParam);

    // Runs the migrate function as part of the deploy, and again whenever its bundle changes
    // (any new migration file changes it). If a migration fails, the deploy fails.
    new Trigger(this, 'RunMigrations', {
      handler: migrate,
      invocationType: InvocationType.REQUEST_RESPONSE,
      timeout: Duration.minutes(8),
    });

    this.seedFunction = new ApiFunction(this, 'SeedFunction', {
      config,
      entry: 'lambda/seed.ts',
      functionName: config.seedFunctionName,
      description: 'Wipes and reloads the demo data and demo users (nightly, or invoke by hand)',
      // Up to 5 minutes waiting for a deploy's migration or another reset, then the seed.
      timeout: Duration.minutes(7),
      environment: {
        DATABASE_URL_PARAM: config.database.pooledUrlParam,
        // Only for the demo data lock, which needs a real session (see run-lock.ts).
        DATABASE_URL_DIRECT_PARAM: config.database.directUrlParam,
        COGNITO_USER_POOL_ID: props.userPool.userPoolId,
        DEMO_PASSWORD_PARAM: config.auth.demoPasswordParam,
      },
    });
    this.seedFunction.grantReadParameter(config.database.pooledUrlParam);
    this.seedFunction.grantReadParameter(config.database.directUrlParam);
    // Scheduler invokes the seed asynchronously, so a seed that throws is retried by Lambda, not
    // Scheduler. Same limits as the schedule: Lambda's default (2 retries over up to 6 hours)
    // could reset the demo in the middle of the day.
    this.seedFunction.configureAsyncInvoke({ retryAttempts: 2, maxEventAge: Duration.hours(1) });
    this.seedFunction.grantReadParameter(config.auth.demoPasswordParam);
    props.userPool.grant(
      this.seedFunction,
      'cognito-idp:AdminCreateUser',
      'cognito-idp:AdminSetUserPassword',
    );

    // The nightly reset. LambdaInvoke gives the schedule its own role, which only Scheduler may
    // assume, and only for schedules in this account's default schedule group (aws:SourceAccount
    // and aws:SourceArn), and which may only invoke the seed function.
    new Schedule(this, 'NightlyDemoReset', {
      scheduleName: `${config.project}-nightly-demo-reset`,
      description: 'Resets the demo data every night',
      schedule: ScheduleExpression.expression(
        config.demoReset.cron,
        TimeZone.of(config.demoReset.timeZone),
      ),
      timeWindow: TimeWindow.off(),
      target: new LambdaInvoke(this.seedFunction, {
        retryAttempts: 2,
        maxEventAge: Duration.hours(1),
      }),
    });

    new CfnOutput(this, 'SeedFunctionName', {
      value: this.seedFunction.functionName,
      description: 'Invoke this to reload the demo data',
    });
  }
}
