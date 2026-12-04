import { Stack, type StackProps } from 'aws-cdk-lib';
import { CfnBudget } from 'aws-cdk-lib/aws-budgets';
import type { Construct } from 'constructs';
import type { InfraConfig } from './config';

export type AccountStackProps = StackProps & { readonly config: InfraConfig };

/** Alert thresholds, as a percentage of the monthly limit. */
const ACTUAL_THRESHOLDS = [20, 50, 100] as const;
const FORECAST_THRESHOLD = 100;

/**
 * Account-level safety rails. In 1.6 that's the monthly cost budget; 1.8 adds the GitHub OIDC
 * provider and deploy role.
 *
 * The budget covers the whole account, not just resources tagged `project=trellis`, so it also
 * catches anything created by hand or left over from elsewhere.
 */
export class AccountStack extends Stack {
  constructor(scope: Construct, id: string, props: AccountStackProps) {
    super(scope, id, props);
    const { project, budget } = props.config;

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
  }
}
