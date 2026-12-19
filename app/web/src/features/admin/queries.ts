import { graphql } from '../../gql';

/**
 * One page of the admin employee list. `totalCount` is the matches for the whole filter
 * ("Showing 25 of 48"), and `statusCounts` the matches per status for the same search and
 * department (the status switch's counts). "Load more" calls `fetchMore` with `after`, and the
 * cache appends the page (see `createCache` in lib/apollo.ts).
 */
export const AdminEmployeesQuery = graphql(`
  query AdminEmployees($first: Int!, $after: String, $filter: AdminEmployeeFilter) {
    adminEmployees(first: $first, after: $after, filter: $filter) {
      edges {
        cursor
        node {
          ...AdminEmployeeRowFields
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
      totalCount
      statusCounts {
        active
        deactivated
        all
      }
    }
  }
`);

/** The choices the admin pages offer: every department, by name. */
export const AdminEmployeeFormOptionsQuery = graphql(`
  query AdminEmployeeFormOptions {
    adminEmployeeFormOptions {
      departments {
        id
        name
        slug
        color
      }
    }
  }
`);

/**
 * One employee's record, for the editor's header. Null for an ID that matches nobody. (2.5.7
 * adds the form's fields.)
 */
export const AdminEmployeeQuery = graphql(`
  query AdminEmployee($id: ID!) {
    adminEmployee(id: $id) {
      id
      status
      deactivatedAt
      employee {
        id
        displayName
      }
    }
  }
`);

/**
 * Who can manage someone, for the manager picker: active managers and admins matching `search`,
 * leaving out `forEmployeeId` and everyone below them. Up to 10, sorted like the directory.
 */
export const ManagerCandidatesQuery = graphql(`
  query ManagerCandidates($search: String, $forEmployeeId: ID) {
    managerCandidates(search: $search, forEmployeeId: $forEmployeeId) {
      id
      displayName
      initials
      avatarColor
      jobTitle
      department {
        id
        name
        color
      }
    }
  }
`);
