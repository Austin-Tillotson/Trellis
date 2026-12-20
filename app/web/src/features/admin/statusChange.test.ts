import { CombinedGraphQLErrors } from '@apollo/client';
import { describe, expect, it } from 'vitest';
import { adminRecord } from '../../test/admin';
import {
  impactLines,
  oldManagerInactive,
  reportsLine,
  statusFailureFrom,
  type DeactivationImpact,
} from './statusChange';

function impact(counts: Partial<DeactivationImpact> = {}): DeactivationImpact {
  return {
    activeDirectReports: [],
    pendingRequestCount: 0,
    waitingOnThemCount: 0,
    upcomingApprovedCount: 0,
    ...counts,
  };
}

const REPORT = { id: 'r', displayName: 'Tom Ng', initials: 'TN', avatarColor: '#000' };

function graphQLError(message: string, extensions: Record<string, unknown>) {
  return new CombinedGraphQLErrors({ errors: [{ message, extensions }] });
}

describe('reportsLine', () => {
  it('says nothing without reports', () => {
    expect(reportsLine(impact())).toBeNull();
  });

  it('counts one report, or several', () => {
    expect(reportsLine(impact({ activeDirectReports: [REPORT] }))).toBe(
      '1 direct report needs a new manager',
    );
    expect(reportsLine(impact({ activeDirectReports: [REPORT, { ...REPORT, id: 's' }] }))).toBe(
      '2 direct reports need a new manager',
    );
  });
});

describe('impactLines', () => {
  it('has no line for a count of zero', () => {
    expect(impactLines(impact())).toEqual([]);
  });

  it('says what happens to each kind of request, singular', () => {
    expect(
      impactLines(
        impact({ pendingRequestCount: 1, waitingOnThemCount: 1, upcomingApprovedCount: 1 }),
      ),
    ).toEqual([
      '1 pending request will be cancelled.',
      '1 pending request from their reports will move to the new manager.',
      '1 upcoming approved day off stays as they are.',
    ]);
  });

  it('and plural', () => {
    expect(
      impactLines(
        impact({ pendingRequestCount: 2, waitingOnThemCount: 3, upcomingApprovedCount: 2 }),
      ),
    ).toEqual([
      '2 pending requests will be cancelled.',
      '3 pending requests from their reports will move to the new manager.',
      '2 upcoming approved days off stay as they are.',
    ]);
  });

  it('only shows the counts that apply', () => {
    expect(impactLines(impact({ waitingOnThemCount: 3 }))).toEqual([
      '3 pending requests from their reports will move to the new manager.',
    ]);
  });
});

describe('statusFailureFrom', () => {
  it("puts the picker's own field error under the picker", () => {
    const error = graphQLError('Invalid input.', {
      code: 'BAD_USER_INPUT',
      fieldErrors: { reassignReportsTo: 'Choose an active manager outside this person’s team.' },
    });
    expect(statusFailureFrom(error, 'reassignReportsTo')).toEqual({
      kind: 'field',
      message: 'Choose an active manager outside this person’s team.',
    });
  });

  it("shows another field's error as a banner", () => {
    const error = graphQLError('Invalid input.', {
      code: 'BAD_USER_INPUT',
      fieldErrors: { managerId: 'x' },
    });
    expect(statusFailureFrom(error, 'reassignReportsTo')).toEqual({
      kind: 'banner',
      message: 'Invalid input.',
    });
  });

  it('treats a conflict or a refusal as stale, with its message', () => {
    const changed = 'The reporting line changed while you were editing. Reload and try again.';
    expect(statusFailureFrom(graphQLError(changed, { code: 'CONFLICT' }), 'managerId')).toEqual({
      kind: 'stale',
      message: changed,
    });
    const demo = "Demo accounts can't be deactivated.";
    expect(statusFailureFrom(graphQLError(demo, { code: 'FORBIDDEN' }), 'managerId')).toEqual({
      kind: 'stale',
      message: demo,
    });
  });

  it('spots a missing employee', () => {
    const error = graphQLError("We couldn't find that employee.", { code: 'NOT_FOUND' });
    expect(statusFailureFrom(error, 'managerId')).toEqual({ kind: 'notFound' });
  });

  it('asks to try again after anything else', () => {
    expect(statusFailureFrom(new Error('Failed to fetch'), 'managerId')).toEqual({
      kind: 'banner',
      message: "Couldn't save. Check your connection and try again.",
    });
  });
});

describe('oldManagerInactive', () => {
  it('is false while their manager is active', () => {
    expect(oldManagerInactive(adminRecord(1))).toBe(false);
  });

  it("is true when the manager is named but the employee's own link is gone", () => {
    expect(oldManagerInactive(adminRecord(1, { employee: { manager: null } }))).toBe(true);
  });

  it('is false for the head of the company, who has no manager', () => {
    expect(oldManagerInactive(adminRecord(1, { manager: null }))).toBe(false);
  });
});
