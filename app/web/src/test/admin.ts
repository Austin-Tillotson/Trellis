// Admin list data for web tests: rows, the departments and query mocks shaped like the API's.
import type { MockLink } from '@apollo/client/testing';
import {
  AdminEmployeeFormOptionsQuery,
  AdminEmployeeQuery,
  AdminEmployeesQuery,
} from '../features/admin/queries';
import { PAGE_SIZE } from '../features/admin/useAdminEmployees';
import type {
  AdminEmployeeFilter,
  AdminEmployeeRecordFieldsFragment,
  AdminEmployeeRowFieldsFragment,
} from '../gql/graphql';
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
    // Saves refetch it, so it answers any number of times.
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: {
      data: {
        adminEmployeeFormOptions: {
          __typename: 'AdminEmployeeFormOptions',
          departments: [ENGINEERING, PEOPLE_OPS],
          locations: ['Denver', 'Remote'],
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

/** Jordan, as the manager picker and a record show him. */
export const JORDAN_OPTION = {
  __typename: 'Employee',
  id: '40da39aa-1d68-5ed9-87b0-2b50983c650a',
  displayName: 'Jordan Reyes',
  initials: 'JR',
  avatarColor: '#7c83ff',
  jobTitle: 'Engineering Manager',
  department: {
    __typename: 'Department',
    id: ENGINEERING.id,
    name: 'Engineering',
    color: '#7c83ff',
  },
} as const;

type RecordOverrides = Partial<Omit<AdminEmployeeRecordFieldsFragment, 'employee' | 'manager'>> & {
  employee?: Partial<AdminEmployeeRecordFieldsFragment['employee']>;
  manager?: AdminEmployeeRecordFieldsFragment['manager'];
};

/** Employee number `n`'s whole record, as the editor loads it: active, under Jordan. */
export function adminRecord(n: number, overrides: RecordOverrides = {}) {
  const { id } = adminRow(n);
  const { employee, ...rest } = overrides;
  return {
    __typename: 'AdminEmployee' as const,
    id,
    email: `person${n}@trellis.dev`,
    role: 'EMPLOYEE' as const,
    status: 'ACTIVE' as const,
    deactivatedAt: null,
    hasLogin: false,
    canChangeRole: true,
    canDeactivate: true,
    manager: JORDAN_OPTION,
    ...rest,
    employee: {
      __typename: 'Employee' as const,
      id,
      isViewer: false,
      firstName: 'Person',
      lastName: String(n),
      preferredName: null,
      pronouns: null,
      displayName: `Person ${n}`,
      jobTitle: 'Software Engineer',
      location: 'Denver',
      hireDate: '2021-04-12',
      phone: null,
      department: { __typename: 'Department' as const, id: ENGINEERING.id },
      // The employee's own manager link: null when that manager is inactive or there's none.
      manager:
        rest.manager === null
          ? null
          : { __typename: 'Employee' as const, id: (rest.manager ?? JORDAN_OPTION).id },
      ...employee,
    },
  };
}

/** A mock answering `adminEmployee(id)` with a record, or null for an ID that matches nobody. */
export function adminEmployeeMock(
  id: string,
  record: ReturnType<typeof adminRecord> | null,
): MockLink.MockedResponse {
  return {
    request: { query: AdminEmployeeQuery, variables: { id } },
    result: { data: { adminEmployee: record } },
  };
}
