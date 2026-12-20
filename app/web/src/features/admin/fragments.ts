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

/** An employee's whole record, as the editor shows and saves it. */
export const AdminEmployeeRecordFields = graphql(`
  fragment AdminEmployeeRecordFields on AdminEmployee {
    id
    email
    role
    status
    deactivatedAt
    hasLogin
    canChangeRole
    canDeactivate
    manager {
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
    employee {
      id
      isViewer
      firstName
      lastName
      preferredName
      pronouns
      displayName
      jobTitle
      location
      hireDate
      phone
      department {
        id
      }
      # Null when their manager is inactive (AdminEmployee.manager still names them).
      manager {
        id
      }
    }
  }
`);
