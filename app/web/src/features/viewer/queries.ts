import { graphql } from '../../gql';

/**
 * The signed-in employee, for the app shell and the dashboard greeting. Loaded once by the layout
 * and cached by Apollo, so the dashboard's copy costs no extra request.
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
  }
`);
