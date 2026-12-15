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

/** Enough to show someone with `PersonSummary`: avatar, name and job title. */
export const PersonSummaryFields = graphql(`
  fragment PersonSummaryFields on Employee {
    id
    displayName
    initials
    avatarColor
    jobTitle
  }
`);

/** Everything the profile panel shows. */
export const ProfileFields = graphql(`
  fragment ProfileFields on Employee {
    id
    displayName
    initials
    avatarColor
    jobTitle
    preferredName
    pronouns
    email
    phone
    location
    hireDate
    bio
    isViewer
    skills {
      id
      name
    }
    manager {
      ...PersonSummaryFields
    }
    directReports {
      ...PersonSummaryFields
    }
    reportingChain {
      id
      displayName
    }
  }
`);
