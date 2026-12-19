import { graphql } from '../../gql';

/**
 * The signed-in employee, for the app shell and the dashboard greeting. Loaded once by the layout
 * and cached by Apollo, so the dashboard's copy costs no extra request. It carries the nav
 * badges' counts, which so cost no request of their own: how many requests wait on them (0 for
 * most people, also the Approvals tab's count) and how many posts by others they haven't opened
 * (also the Announcements page's "Unread · N").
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
    unreadAnnouncementCount
  }
`);
