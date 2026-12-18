// Directory data for web tests: rows, filter options, profiles and query mocks shaped like the
// API's.
import type { MockLink } from '@apollo/client/testing';
import {
  EmployeeFilterOptionsQuery,
  EmployeeProfileQuery,
  EmployeesQuery,
} from '../features/employees/queries';
import { PAGE_SIZE } from '../features/employees/useEmployeeDirectory';
import type {
  EmployeeFilter,
  EmployeeRowFieldsFragment,
  PersonSummaryFieldsFragment,
  ProfileFieldsFragment,
} from '../gql/graphql';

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

/** An approved absence's days, as `AbsenceDatesFields` gives them. */
export function absenceDates(startDate: string, endDate: string, id = `absence-${startDate}`) {
  return { __typename: 'Absence', id, startDate, endDate } as const;
}

/** A directory row for employee number `n`, with a stable ID and name. Nobody is out. */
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
    currentAbsence: null,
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

export const NINA_ID = '16d4543a-df00-5119-9ae7-e87490f1b044';
export const JORDAN_ID = '40da39aa-1d68-5ed9-87b0-2b50983c650a';
export const MARCUS_ID = 'e-marcus';
export const HELEN_ID = 'e-helen';

/** Someone as a profile lists them: their manager or a report. */
export function personSummary(
  id: string,
  displayName: string,
  jobTitle: string,
): PersonSummaryFieldsFragment {
  const person = {
    __typename: 'Employee',
    id,
    displayName,
    initials: 'XX',
    avatarColor: '#7c83ff',
    jobTitle,
  };
  return person;
}

/** Nina Alvarez's profile, as the API returns it, with no absences. Override any field. */
export function profile(overrides: Partial<ProfileFieldsFragment> = {}): ProfileFieldsFragment {
  // Built first and spread, since the generated type has no `__typename` (see FILTER_OPTIONS).
  const base = {
    __typename: 'Employee',
    id: NINA_ID,
    displayName: 'Nina Alvarez',
    initials: 'NA',
    avatarColor: '#f0abfc',
    jobTitle: 'Senior Software Engineer',
    preferredName: null,
    pronouns: 'she/her',
    email: 'nina.alvarez@trellis.dev',
    phone: '(555) 014-2231',
    location: 'Denver',
    hireDate: '2021-03-15',
    bio: 'Platform team. Ask me about caching.',
    isViewer: false,
    currentAbsence: null,
    nextAbsence: null,
    skills: [{ __typename: 'Skill', id: GRAPHQL_SKILL.id, name: 'GraphQL' }],
    manager: personSummary(JORDAN_ID, 'Jordan Reyes', 'Engineering Manager'),
    directReports: [],
    // Nearest first, as the API gives it.
    reportingChain: [
      { __typename: 'Employee', id: JORDAN_ID, displayName: 'Jordan Reyes' },
      { __typename: 'Employee', id: MARCUS_ID, displayName: 'Marcus Lee' },
      { __typename: 'Employee', id: HELEN_ID, displayName: 'Helen Ward' },
    ],
  };
  return { ...base, ...overrides };
}

/** A mock answering the profile query for `id` with `employee` (`null`: not found). */
export function profileMock(
  id: string,
  employee: ProfileFieldsFragment | null,
): MockLink.MockedResponse {
  return {
    request: { query: EmployeeProfileQuery, variables: { id } },
    result: { data: { employee } },
  };
}
