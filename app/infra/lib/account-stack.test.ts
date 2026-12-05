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
