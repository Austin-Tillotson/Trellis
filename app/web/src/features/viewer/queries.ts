import { graphql } from '../../gql';

/** The signed-in employee, for the app shell. Loaded once by the layout and cached by Apollo. */
export const ViewerQuery = graphql(`
  query Viewer {
    me {
      id
      displayName
      initials
      avatarColor
      jobTitle
      role
    }
  }
`);
