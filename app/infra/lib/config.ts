// Settings shared by every stack. Nothing here is secret, and nothing personal is committed:
// the AWS account comes from your CLI profile and the alert email from the environment.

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
  readonly budget: {
    /** Monthly limit in USD. The design targets $0, so any alert at all means something unexpected. */
    readonly limitUsd: number;
    /** Where budget alerts are emailed. */
    readonly alertEmail: string;
  };
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

  return {
    project: 'trellis',
    stage: 'prod',
    account: env.CDK_DEFAULT_ACCOUNT,
    region: 'us-east-1',
    budget: { limitUsd: 5, alertEmail },
  };
}
