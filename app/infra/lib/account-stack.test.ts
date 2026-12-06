import { Match } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { synthStack, templateOf } from './test-utils';

describe('AccountStack', () => {
  it('creates one $5 monthly cost budget that ignores credits and refunds', () => {
    const template = templateOf('trellis-account');
    template.resourceCountIs('AWS::Budgets::Budget', 1);
    template.hasResourceProperties('AWS::Budgets::Budget', {
      Budget: {
        BudgetName: 'trellis-monthly-cost',
        BudgetType: 'COST',
        TimeUnit: 'MONTHLY',
        BudgetLimit: { Amount: 5, Unit: 'USD' },
        CostTypes: { IncludeCredit: false, IncludeRefund: false },
      },
    });
  });

  it('emails at 20%, 50% and 100% of actual spend and 100% of forecast', () => {
    const budget = Object.values(
      templateOf('trellis-account').findResources('AWS::Budgets::Budget'),
    )[0];
    const notifications = (
      budget?.Properties as {
        NotificationsWithSubscribers: {
          Notification: { NotificationType: string; Threshold: number };
          Subscribers: { SubscriptionType: string; Address: string }[];
        }[];
      }
    ).NotificationsWithSubscribers;

    expect(
      notifications.map((n) => `${n.Notification.NotificationType}:${n.Notification.Threshold}`),
    ).toEqual(['ACTUAL:20', 'ACTUAL:50', 'ACTUAL:100', 'FORECASTED:100']);
    for (const n of notifications) {
      expect(n.Subscribers).toEqual([{ SubscriptionType: 'EMAIL', Address: 'alerts@example.com' }]);
    }
  });

  it('tags the budget itself project=trellis', () => {
    expect(synthStack('trellis-account').tags).toEqual({ project: 'trellis' });
    templateOf('trellis-account').hasResourceProperties('AWS::Budgets::Budget', {
      ResourceTags: [{ Key: 'project', Value: 'trellis' }],
    });
  });
});

describe('AccountStack GitHub deploy access', () => {
  const template = () => templateOf('trellis-account');

  it('trusts GitHub Actions tokens for the AWS STS audience', () => {
    template().hasResourceProperties('AWS::IAM::OIDCProvider', {
      Url: 'https://token.actions.githubusercontent.com',
      ClientIdList: ['sts.amazonaws.com'],
    });
  });

  it('lets only workflows on Austin-Tillotson/Trellis main assume the deploy role', () => {
    template().hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'trellis-github-deploy',
      MaxSessionDuration: 3600,
      AssumeRolePolicyDocument: {
        Statement: [
          {
            Action: 'sts:AssumeRoleWithWebIdentity',
            Effect: 'Allow',
            Principal: { Federated: Match.anyValue() },
            Condition: {
              StringEquals: {
                'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
                'token.actions.githubusercontent.com:sub':
                  'repo:Austin-Tillotson@264837640/Trellis@1478346269:ref:refs/heads/main',
              },
            },
          },
        ],
      },
    });
  });

  it('may only use the CDK bootstrap roles and invoke the seed function', () => {
    const policies = Object.values(template().findResources('AWS::IAM::Policy'));
    expect(policies).toHaveLength(1);
    const statements = (
      policies[0]?.Properties as {
        PolicyDocument: { Statement: { Sid: string; Action: string; Resource: unknown }[] };
      }
    ).PolicyDocument.Statement;

    expect(statements.map((s) => [s.Sid, s.Action])).toEqual([
      ['UseCdkBootstrapRoles', 'sts:AssumeRole'],
      ['InvokeSeedFunction', 'lambda:InvokeFunction'],
    ]);
    const resources = JSON.stringify(statements.map((s) => s.Resource));
    expect(resources).toContain(':role/cdk-hnb659fds-*-');
    expect(resources).toContain(':function:trellis-seed');
    expect(resources).not.toContain('"*"'); // no wildcard-only resource
  });

  it('outputs the role ARN for the GitHub variable', () => {
    template().hasOutput('DeployRoleArn', {});
  });
});
