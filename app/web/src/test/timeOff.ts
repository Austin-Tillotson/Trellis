// Time off data for web tests: balances, requests and holidays shaped like the API's, and query
// mocks. Dates are fixed: tests pin "today" to Tue Dec 15, 2026 with `pinToday`.
import type { MockLink } from '@apollo/client/testing';
import { vi } from 'vitest';
import {
  CancelTimeOffRequestMutation,
  HolidaysQuery,
  MyLeaveBalancesQuery,
  MyLeaveRequestsQuery,
  PendingApprovalCountQuery,
} from '../features/time-off/queries';
import type { LeaveRequestsWhen, MyLeaveRequestFieldsFragment } from '../gql/graphql';

/** The company date the tests run on. */
export const TODAY = '2026-12-15';

/** Fakes only `Date`, at midday in Denver on {@link TODAY}; timers stay real for Apollo. */
export function pinToday() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T19:00:00Z`));
}

export type Balance = {
  type: 'VACATION' | 'SICK' | 'PERSONAL';
  allowance: number;
  used: number;
  pending: number;
};

export const BALANCES: readonly Balance[] = [
  { type: 'VACATION', allowance: 20, used: 7.5, pending: 6 },
  { type: 'SICK', allowance: 8, used: 2, pending: 0 },
  { type: 'PERSONAL', allowance: 4, used: 2, pending: 0 },
];

export function balancesMock(balances: readonly Balance[] = BALANCES): MockLink.MockedResponse {
  return {
    request: { query: MyLeaveBalancesQuery },
    result: {
      data: {
        myLeaveBalances: balances.map((balance) => ({
          __typename: 'LeaveBalance',
          year: 2026,
          remaining: balance.allowance - balance.used - balance.pending,
          ...balance,
        })),
      },
    },
  };
}

const MARCUS = { __typename: 'Employee', id: 'e-marcus', preferredFirstName: 'Marcus' } as const;
const MARCUS_DECIDER = {
  __typename: 'Employee',
  id: 'e-marcus',
  displayName: 'Marcus Lee',
} as const;

type RequestRow = MyLeaveRequestFieldsFragment & { __typename: 'LeaveRequest' };

/** A request with sensible defaults: a pending one-day vacation, waiting on Marcus. */
export function leaveRequest(overrides: Partial<RequestRow> & { id: string }): RequestRow {
  return {
    __typename: 'LeaveRequest',
    type: 'VACATION',
    startDate: '2027-02-15',
    endDate: '2027-02-15',
    startsMidday: false,
    endsMidday: false,
    days: 1,
    note: null,
    status: 'PENDING',
    approver: MARCUS,
    decidedBy: null,
    decisionNote: null,
    cancelledAt: null,
    submittedAt: '2026-11-28T17:00:00.000Z',
    canCancel: true,
    ...overrides,
  };
}

/** The mockup's rows: one pending (crossing years), then decided ones. */
export const PENDING_TRIP = leaveRequest({
  id: 'r-trip',
  startDate: '2026-12-22',
  endDate: '2027-01-02',
  days: 6,
  note: 'Family trip',
});

export const APPROVED_DAY = leaveRequest({
  id: 'r-approved',
  type: 'PERSONAL',
  startDate: '2026-11-14',
  endDate: '2026-11-14',
  status: 'APPROVED',
  decidedBy: MARCUS_DECIDER,
  canCancel: false,
});

export const DENIED_DAY = leaveRequest({
  id: 'r-denied',
  type: 'PERSONAL',
  startDate: '2026-04-07',
  endDate: '2026-04-07',
  status: 'DENIED',
  decidedBy: MARCUS_DECIDER,
  decisionNote: 'Release week, can we move this?',
  canCancel: false,
});

export function requestsMock(
  when: LeaveRequestsWhen,
  requests: readonly RequestRow[],
): MockLink.MockedResponse {
  return {
    request: { query: MyLeaveRequestsQuery, variables: { when } },
    result: { data: { myLeaveRequests: requests } },
  };
}

export function cancelMock(request: RequestRow): MockLink.MockedResponse {
  return {
    request: { query: CancelTimeOffRequestMutation, variables: { id: request.id } },
    result: {
      data: {
        cancelTimeOffRequest: {
          ...request,
          status: 'CANCELLED',
          canCancel: false,
          cancelledAt: '2026-12-15T19:00:00.000Z',
        },
      },
    },
  };
}

export const HOLIDAYS = [
  { id: 'h-xmas-eve', date: '2026-12-24', name: 'Christmas Eve' },
  { id: 'h-xmas', date: '2026-12-25', name: 'Christmas Day' },
  { id: 'h-nye', date: '2026-12-31', name: "New Year's Eve" },
  { id: 'h-ny', date: '2027-01-01', name: "New Year's Day" },
  { id: 'h-mlk', date: '2027-01-18', name: 'Martin Luther King Jr. Day' },
  { id: 'h-presidents', date: '2027-02-15', name: "Presidents' Day" },
].map((holiday) => ({ __typename: 'Holiday', ...holiday }));

/** The upcoming holidays from {@link TODAY}, a year ahead. */
export function upcomingHolidaysMock(holidays = HOLIDAYS): MockLink.MockedResponse {
  return {
    request: { query: HolidaysQuery, variables: { from: TODAY, to: '2027-12-15' } },
    result: { data: { holidays } },
  };
}

/** All of 2027's holidays. */
export function nextYearHolidaysMock(): MockLink.MockedResponse {
  return {
    request: { query: HolidaysQuery, variables: { from: '2027-01-01', to: '2027-12-31' } },
    result: { data: { holidays: HOLIDAYS.filter((holiday) => holiday.date >= '2027') } },
  };
}

export function pendingCountMock(count: number): MockLink.MockedResponse {
  return {
    request: { query: PendingApprovalCountQuery },
    result: { data: { pendingApprovalCount: count } },
  };
}
