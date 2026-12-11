import { graphql } from '../../../gql';

/**
 * The viewer's immediate circle, for the My team widget: their manager, their direct reports, and
 * their peers (others with the same manager). One request; the API batches the reports and peers
 * into a single SQL query.
 */
export const MyTeamQuery = graphql(`
  query MyTeam {
    me {
      id
      manager {
        ...PersonSummaryFields
      }
      directReports {
        ...PersonSummaryFields
      }
      peers {
        ...PersonSummaryFields
      }
    }
  }
`);
