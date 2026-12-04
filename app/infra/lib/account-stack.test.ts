import { readFileSync } from 'node:fs';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { buildApp } from './app';
import { loadConfig } from './config';

const config = loadConfig({
  TRELLIS_ALERT_EMAIL: 'alerts@example.com',
  CDK_DEFAULT_ACCOUNT: '123456789012',
});

// Use the same feature flags as `cdk synth`, so tests see what will actually deploy.
const { context } = JSON.parse(readFileSync(new URL('../cdk.json', import.meta.url), 'utf8')) as {
  context: Record<string, unknown>;
};

function synthAccountStack() {
  return buildApp(config, new App({ context })).synth().getStackByName('trellis-account');
}

function accountTemplate() {
  return Template.fromJSON(synthAccountStack().template as Record<string, unknown>);
}

describe('AccountStack', () => {
  it('creates one $5 monthly cost budget that ignores credits and refunds', () => {
    const template = accountTemplate();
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
    const budget = Object.values(accountTemplate().findResources('AWS::Budgets::Budget'))[0];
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

  it('deploys to us-east-1 and tags everything project=trellis', () => {
    const stack = synthAccountStack();
    expect(stack.environment.region).toBe('us-east-1');
    expect(stack.tags).toEqual({ project: 'trellis' });
    accountTemplate().hasResourceProperties('AWS::Budgets::Budget', {
      ResourceTags: [{ Key: 'project', Value: 'trellis' }],
    });
  });
});
