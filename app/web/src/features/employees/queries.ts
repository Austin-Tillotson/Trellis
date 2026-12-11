import { graphql } from '../../gql';

/**
 * One page of the directory. `totalCount` is the number of matches for the whole filter (for
 * "14 employees"); "Load more" calls `fetchMore` with `after`, and the cache appends the page
 * (see `createCache` in lib/apollo.ts).
 */
export const EmployeesQuery = graphql(`
  query Employees($first: Int!, $after: String, $filter: EmployeeFilter) {
    employees(first: $first, after: $after, filter: $filter) {
      edges {
        cursor
        node {
          ...EmployeeRowFields
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
      totalCount
    }
  }
`);

/** The choices in the directory's filters, with counts, and the totals for the page header. */
export const EmployeeFilterOptionsQuery = graphql(`
  query EmployeeFilterOptions {
    employeeFilterOptions {
      departments {
        count
        department {
          id
          name
          slug
          color
        }
      }
      locations {
        name
        count
      }
      skills {
        count
        skill {
          id
          name
        }
      }
    }
  }
`);

/** One employee's profile, or `null` when there's no active employee with that ID. */
export const EmployeeProfileQuery = graphql(`
  query EmployeeProfile($id: ID!) {
    employee(id: $id) {
      ...ProfileFields
    }
  }
`);

/**
 * Saves the viewer's own profile. Returns everything the app shows about them, so Apollo updates
 * the panel, their table row, the sidebar and the greeting from its cache (`Employee:<id>`).
 */
export const UpdateMyProfileMutation = graphql(`
  mutation UpdateMyProfile($input: UpdateMyProfileInput!) {
    updateMyProfile(input: $input) {
      ...ProfileFields
      preferredFirstName
    }
  }
`);
