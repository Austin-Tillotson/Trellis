// Fixtures for the Approvals tab: requests waiting on Jordan, recent decisions, and mocks for
// the queue and both decisions. Today is pinned to Tue Dec 15, 2026 (see `pinToday`).
import type { MockLink } from '@apollo/client/testing';
import {
  ApprovalQueueQuery,
  ApproveTimeOffRequestMutation,
  DenyTimeOffRequestMutation,
  RecentDecisionsQuery,
} from '../features/time-off/queries';
import type { ApprovalFieldsFragment, RecentDecisionsQuery as Recent } from '../gql/graphql';

type Approval = ApprovalFieldsFragment & { __typename: 'LeaveRequest' };

const person = (id: string, first: string, last: string, avatarColor: string) => ({
  __typename: 'Employee' as const,
  id,
  preferredFirstName: first,
  displayName: `${first} ${last}`,
  initials: `${first[0]}${last[0]}`,
  avatarColor,
});

export const NINA = person('e-nina', 'Nina', 'Alvarez', '#f0abfc');
export const LEO = person('e-leo', 'Leo', 'Park', '#fbbf24');
export const RAVI = person('e-ravi', 'Ravi', 'Kumar', '#60a5fa');

function approval(overrides: Partial<Approval> & Pick<Approval, 'id' | 'employee'>): Approval {
  return {
    __typename: 'LeaveRequest',
    type: 'VACATION',
    startDate: '2027-02-15',
    endDate: '2027-02-15',
    startsMidday: false,
    endsMidday: false,
    days: 1,
    note: null,
    submittedAt: '2026-12-15T16:00:00.000Z',
    impact: {
      __typename: 'ApprovalImpact',
      remainingAfter: 10,
      allowance: 20,
      busiestDate: '2027-02-15',
      teamIn: 3,
      teamSize: 4,
      overlapsYourLeave: false,
    } as Approval['impact'],
    ...overrides,
  };
}

/** The mockup's first card: over the holidays, two days old, overlapping Jordan's own leave. */
export const NINA_TRIP = approval({
  id: 'r-nina',
  employee: NINA,
  startDate: '2026-12-21',
  endDate: '2026-12-31',
  days: 7,
  note: 'Visiting family in Spain.',
  submittedAt: '2026-12-13T17:00:00.000Z',
  impact: {
    __typename: 'ApprovalImpact',
    remainingAfter: 4,
    allowance: 20,
    busiestDate: '2026-12-23',
    teamIn: 2,
    teamSize: 4,
    overlapsYourLeave: true,
  } as Approval['impact'],
});

/** Personal days next month, submitted today. */
export const LEO_MOVE = approval({
  id: 'r-leo',
  employee: LEO,
  type: 'PERSONAL',
  startDate: '2027-01-04',
  endDate: '2027-01-05',
  days: 2,
  note: 'Moving apartments.',
  impact: {
    __typename: 'ApprovalImpact',
    remainingAfter: 1,
    allowance: 4,
    busiestDate: '2027-01-05',
    teamIn: 2,
    teamSize: 4,
    overlapsYourLeave: false,
  } as Approval['impact'],
});

/** Sick leave that started yesterday, over a weekend only: no busiest working day. */
export const RAVI_SICK = approval({
  id: 'r-ravi',
  employee: RAVI,
  type: 'SICK',
  startDate: '2026-12-12',
  endDate: '2026-12-13',
  days: 0,
  submittedAt: '2026-10-01T16:00:00.000Z',
  impact: {
    __typename: 'ApprovalImpact',
    remainingAfter: 8,
    allowance: 8,
    busiestDate: null,
    teamIn: 4,
    teamSize: 4,
    overlapsYourLeave: false,
  } as Approval['impact'],
});

type Decision = Recent['recentDecisions'][number] & { __typename: 'LeaveRequest' };

export function decision(
  request: Approval,
  status: 'APPROVED' | 'DENIED',
  decidedAt = '2026-12-15T18:00:00.000Z',
): Decision {
  return {
    __typename: 'LeaveRequest',
    id: request.id,
    employee: {
      __typename: 'Employee',
      id: request.employee.id,
      displayName: request.employee.displayName,
      initials: request.employee.initials,
      avatarColor: request.employee.avatarColor,
    } as Decision['employee'],
    type: request.type,
    startDate: request.startDate,
    endDate: request.endDate,
    status,
    decidedAt,
  };
}

/** Sam's request, approved by Jordan last month. */
export const SAM_DECIDED: Decision = {
  __typename: 'LeaveRequest',
  id: 'r-sam',
  employee: {
    __typename: 'Employee',
    id: 'e-sam',
    displayName: 'Sam Chen',
    initials: 'SC',
    avatarColor: '#60a5fa',
  } as Decision['employee'],
  type: 'VACATION',
  startDate: '2026-12-01',
  endDate: '2026-12-04',
  status: 'APPROVED',
  decidedAt: '2026-11-20T17:00:00.000Z',
};

export function queueMock(queue: readonly Approval[]): MockLink.MockedResponse {
  return { request: { query: ApprovalQueueQuery }, result: { data: { approvalQueue: queue } } };
}

export function recentMock(decisions: readonly Decision[]): MockLink.MockedResponse {
  return {
    request: { query: RecentDecisionsQuery },
    result: { data: { recentDecisions: decisions } },
  };
}

const decided = (id: string, status: string) => ({ __typename: 'LeaveRequest', id, status });

export function approveMock(id: string): MockLink.MockedResponse {
  return {
    request: { query: ApproveTimeOffRequestMutation, variables: { id } },
    result: { data: { approveTimeOffRequest: decided(id, 'APPROVED') } },
  };
}

export function denyMock(id: string, reason: string): MockLink.MockedResponse {
  return {
    request: { query: DenyTimeOffRequestMutation, variables: { id, reason } },
    result: { data: { denyTimeOffRequest: decided(id, 'DENIED') } },
  };
}

/** Approving `id` fails with a CONFLICT carrying `message`. */
export function approveConflictMock(id: string, message: string): MockLink.MockedResponse {
  return {
    request: { query: ApproveTimeOffRequestMutation, variables: { id } },
    result: { errors: [{ message, extensions: { code: 'CONFLICT' } }] },
  };
}

/** Denying `id` fails with a CONFLICT carrying `message`. */
export function denyConflictMock(
  id: string,
  reason: string,
  message: string,
): MockLink.MockedResponse {
  return {
    request: { query: DenyTimeOffRequestMutation, variables: { id, reason } },
    result: { errors: [{ message, extensions: { code: 'CONFLICT' } }] },
  };
}
