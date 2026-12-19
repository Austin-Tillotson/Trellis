// Admin list data for web tests: rows, the departments and query mocks shaped like the API's.
import type { MockLink } from '@apollo/client/testing';
import {
  AdminEmployeeFormOptionsQuery,
  AdminEmployeeQuery,
  AdminEmployeesQuery,
} from '../features/admin/queries';
import { PAGE_SIZE } from '../features/admin/useAdminEmployees';
import type { AdminEmployeeFilter, AdminEmployeeRowFieldsFragment } from '../gql/graphql';
import { ENGINEERING, PEOPLE_OPS } from './employees';

/** A row of the admin table for employee number `n`: active, no login, an employee. */
export function adminRow(
  n: number,
  overrides: Partial<AdminEmployeeRowFieldsFragment> = {},
): AdminEmployeeRowFieldsFragment {
  const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  // Built first and spread, since the generated type has no `__typename` (Apollo needs it).
  const row = {
    __typename: 'AdminEmployee',
    id,
    email: `person${n}@trellis.dev`,
    role: 'EMPLOYEE',
    status: 'ACTIVE',
    deactivatedAt: null,
    hasLogin: false,
    manager: { __typename: 'Employee', id: 'manager-1', displayName: 'Jordan Reyes' },
    employee: {
      __typename: 'Employee',
      id,
      displayName: `Person ${n}`,
      initials: 'PN',
      avatarColor: '#60a5fa',
      jobTitle: 'Software Engineer',
      department: ENGINEERING,
    },
  } as const;
  return { ...row, ...overrides };
}

/** `adminRow` for numbers `from` to `to`, inclusive. */
export function adminRows(from: number, to: number): AdminEmployeeRowFieldsFragment[] {
  return Array.from({ length: to - from + 1 }, (_, i) => adminRow(from + i));
}

export function adminFormOptionsMock(): MockLink.MockedResponse {
  return {
    request: { query: AdminEmployeeFormOptionsQuery },
    result: {
      data: {
        adminEmployeeFormOptions: {
          __typename: 'AdminEmployeeFormOptions',
          departments: [ENGINEERING, PEOPLE_OPS],
        },
      },
    },
  };
}

type PageMock = {
  filter?: AdminEmployeeFilter;
  after?: string;
  rows: AdminEmployeeRowFieldsFragment[];
  hasNextPage?: boolean;
  totalCount?: number;
  statusCounts?: { active: number; deactivated: number; all: number };
};

/** A mock answering one page of `adminEmployees`. Cursors are the rows' IDs. */
export function adminEmployeesMock({
  filter = { status: 'ACTIVE' },
  after,
  rows,
  hasNextPage = false,
  totalCount = rows.length,
  statusCounts = { active: totalCount, deactivated: 2, all: totalCount + 2 },
}: PageMock): MockLink.MockedResponse {
  return {
    request: {
      query: AdminEmployeesQuery,
      variables: { first: PAGE_SIZE, filter, ...(after ? { after } : {}) },
    },
    result: {
      data: {
        adminEmployees: {
          __typename: 'AdminEmployeeConnection',
          edges: rows.map((node) => ({ __typename: 'AdminEmployeeEdge', cursor: node.id, node })),
          pageInfo: { __typename: 'PageInfo', hasNextPage, endCursor: rows.at(-1)?.id ?? null },
          totalCount,
          statusCounts: { __typename: 'AdminEmployeeStatusCounts', ...statusCounts },
        },
      },
    },
  };
}

/** A mock answering `adminEmployee` for `id` with `record` (null: nobody has that ID). */
export function adminEmployeeMock(
  id: string,
  record: { displayName: string; status?: 'ACTIVE' | 'DEACTIVATED'; deactivatedAt?: string } | null,
): MockLink.MockedResponse {
  return {
    request: { query: AdminEmployeeQuery, variables: { id } },
    result: {
      data: {
        adminEmployee: record && {
          __typename: 'AdminEmployee',
          id,
          status: record.status ?? 'ACTIVE',
          deactivatedAt: record.deactivatedAt ?? null,
          employee: { __typename: 'Employee', id, displayName: record.displayName },
        },
      },
    },
  };
}
