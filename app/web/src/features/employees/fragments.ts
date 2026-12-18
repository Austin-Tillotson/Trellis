import { graphql } from '../../gql';

/** The days of an absence, enough for `AbsencePill` and "Away Dec 22 – Jan 2". */
export const AbsenceDatesFields = graphql(`
  fragment AbsenceDatesFields on Absence {
    id
    startDate
    endDate
  }
`);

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
    currentAbsence {
      ...AbsenceDatesFields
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
    currentAbsence {
      ...AbsenceDatesFields
    }
    nextAbsence {
      ...AbsenceDatesFields
    }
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
