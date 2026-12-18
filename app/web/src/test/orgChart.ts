// A small org chart for web tests, shaped like the API's `orgChart` result. The three demo
// viewers (see test/viewer.ts) are in it with the same IDs:
//
//     Helen Ward (CEO)
//     ├─ Marcus Lee
//     │  └─ Jordan Reyes      (demo manager, e-jordan)
//     │     ├─ Nina Alvarez
//     │     └─ Sam Chen       (demo employee, e-sam)
//     ├─ Elena Rossi
//     │  └─ Ruby Hughes
//     └─ Priya Shah           (demo admin, e-priya)
//        └─ Omar Haddad
import type { MockLink } from '@apollo/client/testing';
import {
  OrgChartQuery,
  OrgPersonQuery,
  type OrgChartPerson,
} from '../features/employees/org/queries';

const ENGINEERING = {
  __typename: 'Department',
  id: 'd-eng',
  name: 'Engineering',
  slug: 'engineering',
  color: '#7c83ff',
} as const;
const DESIGN = {
  __typename: 'Department',
  id: 'd-design',
  name: 'Design',
  slug: 'design',
  color: '#f0abfc',
} as const;
const PEOPLE_OPS = {
  __typename: 'Department',
  id: 'd-people',
  name: 'People Ops',
  slug: 'people-ops',
  color: '#4ade80',
} as const;
const EXECUTIVE = {
  __typename: 'Department',
  id: 'd-exec',
  name: 'Executive',
  slug: 'executive',
  color: '#e5e5ea',
} as const;

function person(
  id: string,
  displayName: string,
  managerId: string | null,
  jobTitle: string,
  department: OrgChartPerson['department'],
): OrgChartPerson {
  const [first = '', last = ''] = displayName.split(' ');
  return {
    __typename: 'Employee',
    id,
    managerId,
    displayName,
    initials: `${first[0] ?? ''}${last[0] ?? ''}`,
    avatarColor: '#a78bfa',
    jobTitle,
    department,
    currentAbsence: null,
  } as OrgChartPerson;
}

/** Sorted by last name, as the API returns them. Nobody is out (see `withAbsences`). */
export const ORG_CHART: OrgChartPerson[] = [
  person('nina', 'Nina Alvarez', 'e-jordan', 'Senior Software Engineer', ENGINEERING),
  person('e-sam', 'Sam Chen', 'e-jordan', 'Software Engineer', ENGINEERING),
  person('omar', 'Omar Haddad', 'e-priya', 'People Partner', PEOPLE_OPS),
  person('ruby', 'Ruby Hughes', 'elena', 'Brand Designer', DESIGN),
  person('marcus', 'Marcus Lee', 'helen', 'VP of Engineering', ENGINEERING),
  person('e-jordan', 'Jordan Reyes', 'marcus', 'Engineering Manager', ENGINEERING),
  person('elena', 'Elena Rossi', 'helen', 'Director of Design', DESIGN),
  person('e-priya', 'Priya Shah', 'helen', 'Head of People', PEOPLE_OPS),
  person('helen', 'Helen Ward', null, 'Chief Executive Officer', EXECUTIVE),
];

/** The fixture with `currentAbsence` set for the people in `absences`, by ID. */
export function withAbsences(
  absences: Record<string, OrgChartPerson['currentAbsence']>,
): OrgChartPerson[] {
  return ORG_CHART.map((p) =>
    p.id in absences ? { ...p, currentAbsence: absences[p.id] ?? null } : p,
  );
}

/** A mock answering the `orgChart` query with `people` (the fixture above by default). */
export function orgChartMock(people: OrgChartPerson[] = ORG_CHART): MockLink.MockedResponse {
  return { request: { query: OrgChartQuery }, result: { data: { orgChart: people } } };
}

/** A mock for the `orgChart` query that fails. */
export function orgChartErrorMock(): MockLink.MockedResponse {
  return { request: { query: OrgChartQuery }, error: new Error('Network down') };
}

/** Where each fixture person works; anyone not listed is in Denver. */
const LOCATIONS: Record<string, string> = { helen: 'New York', elena: 'London', ruby: 'London' };

/** Everyone below `id` in the fixture, at any depth. */
function teamOf(id: string): string[] {
  const direct = ORG_CHART.filter((p) => p.managerId === id).map((p) => p.id);
  return [...direct, ...direct.flatMap(teamOf)];
}

/**
 * Mocks answering the person card's `OrgPerson` query for everyone in the fixture, as often as
 * asked: location from the table above, team sizes worked out from the tree. Helen leads 8
 * (3 direct), Jordan 2, Nina none.
 */
export function orgPersonMocks(): MockLink.MockedResponse[] {
  return ORG_CHART.map(({ id }) => ({
    request: { query: OrgPersonQuery, variables: { id } },
    result: {
      data: {
        employee: {
          __typename: 'Employee',
          id,
          location: LOCATIONS[id] ?? 'Denver',
          teamSize: teamOf(id).length,
          directReportCount: ORG_CHART.filter((p) => p.managerId === id).length,
        },
      },
    },
    maxUsageCount: Number.POSITIVE_INFINITY,
  }));
}
