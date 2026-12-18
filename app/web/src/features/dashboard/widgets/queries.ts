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

/**
 * Approved absences overlapping `from` to `to`, for Who's out: one per request, with who it is.
 * No leave type: the API keeps that private.
 */
export const WhosOutQuery = graphql(`
  query WhosOut($from: Date!, $to: Date!, $scope: AbsenceScope!) {
    whosOut(from: $from, to: $to, scope: $scope) {
      id
      startDate
      endDate
      employee {
        id
        displayName
        initials
        avatarColor
      }
    }
  }
`);
