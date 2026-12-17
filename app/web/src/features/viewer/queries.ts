import { graphql } from '../../gql';

/**
 * The signed-in employee, for the app shell and the dashboard greeting. Loaded once by the layout
 * and cached by Apollo, so the dashboard's copy costs no extra request. It carries how many
 * requests wait on them (0 for most people), for the nav badge and the Approvals tab's count,
 * which so cost no request of their own.
 */
export const ViewerQuery = graphql(`
  query Viewer {
    me {
      id
      preferredFirstName
      displayName
      initials
      avatarColor
      jobTitle
      role
      department {
        id
        name
      }
    }
    pendingApprovalCount
  }
`);
