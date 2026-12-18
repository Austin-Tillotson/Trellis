import { graphql } from '../../../gql';
import type { OrgChartQuery as OrgChartQueryResult } from '../../../gql/graphql';

/**
 * Every active employee with just enough to draw their card; the tree is built in the browser
 * from `managerId` (see `buildOrgTree`), and who's out today (`currentAbsence`, one batched SQL
 * query). The API answers it with three SQL queries.
 */
export const OrgChartQuery = graphql(`
  query OrgChart {
    orgChart {
      id
      managerId
      displayName
      initials
      avatarColor
      jobTitle
      department {
        id
        name
        slug
        color
      }
      currentAbsence {
        ...AbsenceDatesFields
      }
    }
  }
`);

/** One person on the chart, as `OrgChartQuery` returns them. */
export type OrgChartPerson = OrgChartQueryResult['orgChart'][number];

/**
 * What the person card adds to the chart's own data for the selected person: where they work
 * and how many people they lead. `employee` is null for an unknown or departed person.
 */
export const OrgPersonQuery = graphql(`
  query OrgPerson($id: ID!) {
    employee(id: $id) {
      id
      location
      teamSize
      directReportCount
    }
  }
`);
