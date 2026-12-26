// Settings shared by every stack. Nothing here is secret, and nothing personal is committed:
// the AWS account comes from your CLI profile and the alert email from the environment.
import { fileURLToPath } from 'node:url';

/** Everything the stacks need to know about the deployment. */
export type InfraConfig = {
  /** Lower-case project name, used for the `project` tag and resource name prefixes. */
  readonly project: string;
  /** The one AWS environment Trellis is deployed to. */
  readonly stage: 'prod';
  /** AWS account ID, taken from the active CLI profile. Undefined when synthesizing without credentials. */
  readonly account: string | undefined;
  /** The single region everything runs in. */
  readonly region: string;
  /** Shown by `/api/health`. CI sets `APP_VERSION` to the git SHA; manual deploys say `local`. */
  readonly appVersion: string;
  readonly budget: {
    /** Monthly limit in USD. The design targets $0, so any alert at all means something unexpected. */
    readonly limitUsd: number;
    /** Where budget alerts are emailed. */
    readonly alertEmail: string;
  };
  /** The GitHub repository allowed to deploy, through OIDC (no AWS keys stored in GitHub). */
  readonly github: {
    readonly owner: string;
    /** GitHub's numeric ID for the owner. It never changes, even if the account is renamed. */
    readonly ownerId: number;
    readonly repo: string;
    /** GitHub's numeric ID for the repository. It never changes, even if the repo is renamed. */
    readonly repoId: number;
    /** Only workflows running on this branch may assume the deploy role. */
    readonly branch: string;
  };
  /** Fixed name of the seed Lambda, so people and the reseed workflow can invoke it. */
  readonly seedFunctionName: string;
  /** When EventBridge Scheduler resets the demo data each night. */
  readonly demoReset: {
    /** A Scheduler cron expression: minutes, hours, day of month, month, day of week, year. */
    readonly cron: string;
    /** The IANA time zone the cron is read in, so the reset follows daylight saving. */
    readonly timeZone: string;
  };
  /**
   * Names (never values) of the SSM `SecureString` parameters holding the Neon connection strings.
   * They're created by hand, because CloudFormation can't create `SecureString` parameters.
   */
  readonly database: {
    /** Neon's pooled endpoint, used by the app. */
    readonly pooledUrlParam: string;
    /** Neon's direct endpoint, used only for migrations. */
    readonly directUrlParam: string;
  };
  /** Demo sign-in (Cognito). */
  readonly auth: {
    /** Name of the SSM `SecureString` holding the shared demo password, created by hand. */
    readonly demoPasswordParam: string;
  };
  /** Absolute paths to the code being deployed. */
  readonly paths: {
    /** `app/api/src`: Lambda entry points live in `lambda/` under it. */
    readonly apiSrc: string;
    /** The repo root, where the single `package-lock.json` is. */
    readonly repoRoot: string;
    /** `app/web/dist`: the production web build (`npm run build -w app/web`). */
    readonly webDist: string;
  };
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const fromHere = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

/**
 * Builds the infrastructure config from environment variables.
 *
 * `TRELLIS_ALERT_EMAIL` is required, so a budget is never deployed without anyone to alert. It's
 * read from the environment (or the git-ignored repo-root `.env`) rather than committed, so the
 * address stays out of the public repo. `CDK_DEFAULT_ACCOUNT` is set by the CDK CLI from the
 * active AWS profile.
 *
 * @param env - Environment variables to read; defaults to `process.env`.
 * @throws If `TRELLIS_ALERT_EMAIL` is missing or isn't an email address.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): InfraConfig {
  const alertEmail = env.TRELLIS_ALERT_EMAIL?.trim();
  if (!alertEmail || !EMAIL.test(alertEmail)) {
    throw new Error(
      'TRELLIS_ALERT_EMAIL must be set to the email address that receives AWS budget alerts. ' +
        'Add it to the repo-root .env (git-ignored) or set it in your shell.',
    );
  }

  const project = 'trellis';
  const stage = 'prod';
  return {
    project,
    stage,
    account: env.CDK_DEFAULT_ACCOUNT,
    region: 'us-east-1',
    appVersion: env.APP_VERSION?.trim() || 'local',
    budget: { limitUsd: 5, alertEmail },
    github: {
      owner: 'Austin-Tillotson',
      ownerId: 264837640,
      repo: 'Trellis',
      repoId: 1478346269,
      branch: 'main',
    },
    seedFunctionName: `${project}-seed`,
    demoReset: { cron: 'cron(0 3 * * ? *)', timeZone: 'America/Denver' },
    database: {
      pooledUrlParam: `/${project}/${stage}/database-url`,
      directUrlParam: `/${project}/${stage}/database-url-direct`,
    },
    auth: { demoPasswordParam: `/${project}/${stage}/demo-password` },
    paths: {
      apiSrc: fromHere('../../api/src'),
      repoRoot: fromHere('../../..'),
      webDist: fromHere('../../web/dist'),
    },
  };
}
