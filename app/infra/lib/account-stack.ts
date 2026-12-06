import { CfnOutput, Duration, Stack, type StackProps } from 'aws-cdk-lib';
import { CfnBudget } from 'aws-cdk-lib/aws-budgets';
import {
  OidcProviderNative,
  PolicyStatement,
  Role,
  WebIdentityPrincipal,
} from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';
import type { InfraConfig } from './config';

export type AccountStackProps = StackProps & { readonly config: InfraConfig };

/** Alert thresholds, as a percentage of the monthly limit. */
const ACTUAL_THRESHOLDS = [20, 50, 100] as const;
const FORECAST_THRESHOLD = 100;

/** GitHub Actions' token issuer. AWS trusts tokens it signs for the audience below. */
const GITHUB_OIDC_HOST = 'token.actions.githubusercontent.com';
const GITHUB_OIDC_AUDIENCE = 'sts.amazonaws.com';

/** CDK's default bootstrap qualifier: part of the bootstrap roles' names. */
const CDK_BOOTSTRAP_QUALIFIER = 'hnb659fds';

/**
 * Account-level safety rails and access:
 *
 * - **Budget:** a monthly cost budget for the whole account, not just resources tagged
 *   `project=trellis`, so it also catches anything created by hand or left over from elsewhere.
 * - **GitHub OIDC provider and deploy role:** lets GitHub Actions deploy without any AWS keys
 *   stored in GitHub. Each workflow run gets a short-lived token from GitHub, and AWS exchanges it
 *   for temporary credentials, but only for workflows running on this repo's `main` branch.
 */
export class AccountStack extends Stack {
  constructor(scope: Construct, id: string, props: AccountStackProps) {
    super(scope, id, props);
    const { project, budget, github, seedFunctionName } = props.config;

    const subscribers = [{ subscriptionType: 'EMAIL', address: budget.alertEmail }];

    new CfnBudget(this, 'MonthlyCostBudget', {
      budget: {
        budgetName: `${project}-monthly-cost`,
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: { amount: budget.limitUsd, unit: 'USD' },
        // Measure real usage before credits and refunds. Otherwise free-tier credits hide the
        // spend and the alerts never fire until the credits run out.
        costTypes: { includeCredit: false, includeRefund: false },
      },
      notificationsWithSubscribers: [
        ...ACTUAL_THRESHOLDS.map((threshold) => ({
          notification: {
            notificationType: 'ACTUAL',
            comparisonOperator: 'GREATER_THAN',
            threshold,
            thresholdType: 'PERCENTAGE',
          },
          subscribers,
        })),
        {
          notification: {
            notificationType: 'FORECASTED',
            comparisonOperator: 'GREATER_THAN',
            threshold: FORECAST_THRESHOLD,
            thresholdType: 'PERCENTAGE',
          },
          subscribers,
        },
      ],
    });

    const githubOidc = new OidcProviderNative(this, 'GitHubOidcProvider', {
      url: `https://${GITHUB_OIDC_HOST}`,
      clientIds: [GITHUB_OIDC_AUDIENCE],
    });

    const deployRole = new Role(this, 'GitHubDeployRole', {
      roleName: `${project}-github-deploy`,
      description: `Assumed by GitHub Actions on ${github.owner}/${github.repo}@${github.branch}`,
      maxSessionDuration: Duration.hours(1),
      assumedBy: new WebIdentityPrincipal(githubOidc.oidcProviderArn, {
        StringEquals: {
          [`${GITHUB_OIDC_HOST}:aud`]: GITHUB_OIDC_AUDIENCE,
          // The token's subject names the repo and branch the workflow runs on. Pull requests and
          // other branches get a different subject, so they can't assume this role. GitHub puts
          // the owner's and repo's numeric IDs next to their names, so a deleted repo whose name
          // someone else later takes can't match.
          [`${GITHUB_OIDC_HOST}:sub`]: githubSubject(github),
        },
      }),
    });

    // The role can't change anything by itself. It may only step into the roles `cdk bootstrap`
    // created, which is how the CDK CLI deploys: upload assets with one, run CloudFormation with
    // another. Those roles' permissions are what actually create resources.
    deployRole.addToPolicy(
      new PolicyStatement({
        sid: 'UseCdkBootstrapRoles',
        actions: ['sts:AssumeRole'],
        resources: [
          `arn:${this.partition}:iam::${this.account}:role/cdk-${CDK_BOOTSTRAP_QUALIFIER}-*-${this.account}-${this.region}`,
        ],
      }),
    );

    // For the reseed workflow. The ARN is built from the fixed name rather than taken from
    // DataStack, so this stack can still be deployed first.
    deployRole.addToPolicy(
      new PolicyStatement({
        sid: 'InvokeSeedFunction',
        actions: ['lambda:InvokeFunction'],
        resources: [
          `arn:${this.partition}:lambda:${this.region}:${this.account}:function:${seedFunctionName}`,
        ],
      }),
    );

    new CfnOutput(this, 'DeployRoleArn', {
      value: deployRole.roleArn,
      description: 'Set as the AWS_DEPLOY_ROLE_ARN variable in GitHub',
    });
  }
}

/**
 * The OIDC subject GitHub Actions puts in tokens for workflows on the deploy branch, e.g.
 * `repo:Owner@123/Repo@456:ref:refs/heads/main`. Names alone (`repo:Owner/Repo:...`) no longer
 * match: GitHub includes the immutable owner and repository IDs.
 */
export function githubSubject(github: InfraConfig['github']): string {
  return `repo:${github.owner}@${github.ownerId}/${github.repo}@${github.repoId}:ref:refs/heads/${github.branch}`;
}
