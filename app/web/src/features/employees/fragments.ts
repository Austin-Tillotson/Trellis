import { graphql } from '../../gql';

/** What one row of the directory table shows. */
export const EmployeeRowFields = graphql(`
  fragment EmployeeRowFields on Employee {
    id
    displayName
    initials
    avatarColor
    jobTitle
    location
    department {
      id
      name
      color
    }
    manager {
      id
      displayName
    }
  }
`);
