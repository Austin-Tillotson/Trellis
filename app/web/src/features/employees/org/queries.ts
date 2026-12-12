import { graphql } from '../../../gql';
import type { OrgChartQuery as OrgChartQueryResult } from '../../../gql/graphql';

/**
 * Every active employee with just enough to draw their card; the tree is built in the browser
 * from `managerId` (see `buildOrgTree`). The API answers it with two SQL queries.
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
    }
  }
`);

/** One person on the chart, as `OrgChartQuery` returns them. */
export type OrgChartPerson = OrgChartQueryResult['orgChart'][number];
