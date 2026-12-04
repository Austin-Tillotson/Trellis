import { graphql } from '../../gql';

/** Temporary Stage A query: five employees for the home page (replaced in 1.13). */
export const DashboardEmployeesQuery = graphql(`
  query DashboardEmployees {
    employees(first: 5) {
      id
      displayName
      jobTitle
      department {
        name
      }
    }
  }
`);
