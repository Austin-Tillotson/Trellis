import { graphql } from '../../gql';

/** What a feed item shows: title, excerpt, author, when, and its dot and tags. */
export const FeedItemFields = graphql(`
  fragment FeedItemFields on Announcement {
    id
    title
    excerpt
    publishedAt
    updatedAt
    isPinned
    isDraft
    isRead
    author {
      id
      displayName
      department {
        id
        name
      }
    }
  }
`);

/** What the post view shows: the feed item's fields plus the body and the author's block. */
export const PostFields = graphql(`
  fragment PostFields on Announcement {
    ...FeedItemFields
    body
    editedAt
    author {
      id
      initials
      avatarColor
      jobTitle
    }
  }
`);

/**
 * The feed for a filter: pinned posts (at most 3), the first page of the rest, and, under Mine,
 * the viewer's drafts. One request, so the groups appear together.
 */
export const AnnouncementFeedQuery = graphql(`
  query AnnouncementFeed(
    $filter: AnnouncementFilter!
    $first: Int!
    $after: String
    $withDrafts: Boolean!
  ) {
    pinnedAnnouncements(filter: $filter) {
      ...FeedItemFields
    }
    announcements(filter: $filter, first: $first, after: $after) {
      edges {
        cursor
        node {
          ...FeedItemFields
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
    myAnnouncementDrafts @include(if: $withDrafts) {
      ...FeedItemFields
    }
  }
`);

/** One post, or null when it doesn't exist or is someone else's draft. */
export const AnnouncementQuery = graphql(`
  query Announcement($id: ID!) {
    announcement(id: $id) {
      ...PostFields
    }
  }
`);

/** Marks a post read for the viewer (their own and drafts stay as they are). */
export const MarkAnnouncementReadMutation = graphql(`
  mutation MarkAnnouncementRead($id: ID!) {
    markAnnouncementRead(id: $id) {
      id
      isRead
    }
  }
`);

/** Marks every published post by others read; returns how many were newly marked. */
export const MarkAllAnnouncementsReadMutation = graphql(`
  mutation MarkAllAnnouncementsRead {
    markAllAnnouncementsRead
  }
`);
