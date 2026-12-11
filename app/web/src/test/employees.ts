// Directory data for web tests: rows, filter options and query mocks shaped like the API's.
import type { MockLink } from '@apollo/client/testing';
import { EmployeeFilterOptionsQuery, EmployeesQuery } from '../features/employees/queries';
import { PAGE_SIZE } from '../features/employees/useEmployeeDirectory';
import type { EmployeeFilter, EmployeeRowFieldsFragment } from '../gql/graphql';

export const ENGINEERING = {
  __typename: 'Department',
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Engineering',
  slug: 'engineering',
  color: '#7c83ff',
} as const;

export const PEOPLE_OPS = {
  __typename: 'Department',
  id: '22222222-2222-4222-8222-222222222222',
  name: 'People Ops',
  slug: 'people-ops',
  color: '#4ade80',
} as const;

export const GRAPHQL_SKILL = {
  __typename: 'Skill',
  id: '33333333-3333-4333-8333-333333333333',
  name: 'GraphQL',
} as const;

/**
 * Filter options as the API returns them. Not annotated with the generated type, which has no
 * `__typename`, though Apollo needs it in mocked results. (Passing it to functions that take
 * the generated type still checks that it fits.)
 */
export const FILTER_OPTIONS = {
  __typename: 'EmployeeFilterOptions',
  departments: [
    { __typename: 'DepartmentOption', count: 16, department: ENGINEERING },
    { __typename: 'DepartmentOption', count: 4, department: PEOPLE_OPS },
  ],
  locations: [
    { __typename: 'LocationOption', name: 'Denver', count: 12 },
    { __typename: 'LocationOption', name: 'Remote · Austin', count: 8 },
  ],
  skills: [{ __typename: 'SkillOption', count: 6, skill: GRAPHQL_SKILL }],
};

/** A directory row for employee number `n`, with a stable ID and name. */
export function employeeRow(
  n: number,
  overrides: Partial<EmployeeRowFieldsFragment> = {},
): EmployeeRowFieldsFragment {
  const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  // Built first and spread, since the generated type has no `__typename` (see FILTER_OPTIONS).
  const row = {
    __typename: 'Employee',
    id,
    displayName: `Person ${n}`,
    initials: 'PN',
    avatarColor: '#60a5fa',
    jobTitle: 'Software Engineer',
    location: 'Denver',
    department: ENGINEERING,
    manager: { __typename: 'Employee', id: 'manager-1', displayName: 'Jordan Reyes' },
  };
  return { ...row, ...overrides };
}

/** `employeeRow` for numbers `from` to `to`, inclusive. */
export function employeeRows(from: number, to: number): EmployeeRowFieldsFragment[] {
  return Array.from({ length: to - from + 1 }, (_, i) => employeeRow(from + i));
}

export function filterOptionsMock(): MockLink.MockedResponse {
  return {
    request: { query: EmployeeFilterOptionsQuery },
    result: { data: { employeeFilterOptions: FILTER_OPTIONS } },
  };
}

type PageMock = {
  filter?: EmployeeFilter;
  after?: string;
  rows: EmployeeRowFieldsFragment[];
  hasNextPage?: boolean;
  totalCount?: number;
};

/** A mock answering one page of the `employees` query. Cursors are the rows' IDs. */
export function employeesMock({
  filter = {},
  after,
  rows,
  hasNextPage = false,
  totalCount = rows.length,
}: PageMock): MockLink.MockedResponse {
  return {
    request: {
      query: EmployeesQuery,
      variables: { first: PAGE_SIZE, filter, ...(after ? { after } : {}) },
    },
    result: {
      data: {
        employees: {
          __typename: 'EmployeeConnection',
          edges: rows.map((node) => ({ __typename: 'EmployeeEdge', cursor: node.id, node })),
          pageInfo: {
            __typename: 'PageInfo',
            hasNextPage,
            endCursor: rows.at(-1)?.id ?? null,
          },
          totalCount,
        },
      },
    },
  };
}
