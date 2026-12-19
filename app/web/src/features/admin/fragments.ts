import { graphql } from '../../gql';

/** What one row of the admin employee table shows. */
export const AdminEmployeeRowFields = graphql(`
  fragment AdminEmployeeRowFields on AdminEmployee {
    id
    email
    role
    status
    deactivatedAt
    hasLogin
    manager {
      id
      displayName
    }
    employee {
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
