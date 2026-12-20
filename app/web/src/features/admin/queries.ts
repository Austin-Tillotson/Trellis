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

/** The choices the admin pages offer: every department, by name, and the locations in use. */
export const AdminEmployeeFormOptionsQuery = graphql(`
  query AdminEmployeeFormOptions {
    adminEmployeeFormOptions {
      departments {
        id
        name
        slug
        color
      }
      locations
    }
  }
`);

/** One employee's record, for the editor. Null for an ID that matches nobody. */
export const AdminEmployeeQuery = graphql(`
  query AdminEmployee($id: ID!) {
    adminEmployee(id: $id) {
      ...AdminEmployeeRecordFields
    }
  }
`);

/** Adds an employee; the result is their record, to open in the editor. */
export const CreateEmployeeMutation = graphql(`
  mutation CreateEmployee($input: EmployeeInput!) {
    createEmployee(input: $input) {
      ...AdminEmployeeRecordFields
    }
  }
`);

/** Replaces every field of an employee's record (the last save wins). */
export const UpdateEmployeeMutation = graphql(`
  mutation UpdateEmployee($id: ID!, $input: EmployeeInput!) {
    updateEmployee(id: $id, input: $input) {
      ...AdminEmployeeRecordFields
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

/** What deactivating someone would change, from the same queries the mutation runs. */
export const DeactivationImpactQuery = graphql(`
  query DeactivationImpact($id: ID!) {
    deactivationImpact(id: $id) {
      activeDirectReports {
        id
        displayName
        initials
        avatarColor
      }
      pendingRequestCount
      waitingOnThemCount
      upcomingApprovedCount
    }
  }
`);

/** Deactivates someone, moving their direct reports to `reassignReportsTo`. */
export const DeactivateEmployeeMutation = graphql(`
  mutation DeactivateEmployee($id: ID!, $reassignReportsTo: ID) {
    deactivateEmployee(id: $id, reassignReportsTo: $reassignReportsTo) {
      ...AdminEmployeeRecordFields
    }
  }
`);

/** Reactivates someone, under `managerId` if given, else their old manager. */
export const ReactivateEmployeeMutation = graphql(`
  mutation ReactivateEmployee($id: ID!, $managerId: ID) {
    reactivateEmployee(id: $id, managerId: $managerId) {
      ...AdminEmployeeRecordFields
    }
  }
`);
