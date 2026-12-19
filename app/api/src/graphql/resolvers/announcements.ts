// Announcements: thin wrappers over announcements/feed.ts (reading) and posts.ts (writing), plus
// the fields that need the viewer (isRead and the permissions) or a loader (author).
import { z } from 'zod';
import {
  countUnread,
  feedArgsSchema,
  findAnnouncement,
  findFeedPage,
  listDrafts,
  listPinned,
  pinnedArgsSchema,
} from '../../announcements/feed';
import { canDelete, canEdit, canPin } from '../../announcements/permissions';
import { excerpt } from '../../announcements/plain-text';
import {
  createAnnouncement,
  deleteAnnouncement,
  NOT_FOUND,
  publishAnnouncement,
  setAnnouncementPinned,
  updateAnnouncement,
} from '../../announcements/posts';
import { markAllAnnouncementsRead, markAnnouncementRead } from '../../announcements/reads';
import type { Resolvers } from '../../generated/resolvers-types';
import { notFound, parseInput } from '../errors';

/** Any UUID-shaped ID. Checked before querying, so Postgres never sees (and rejects) a bad UUID. */
const idSchema = z.guid();

/** The ID of a post to change. One that isn't a UUID can't be a post: `NOT_FOUND`. */
function postId(id: string): string {
  if (!idSchema.safeParse(id).success) throw notFound(NOT_FOUND);
  return id;
}

export const announcementResolvers = {
  Query: {
    pinnedAnnouncements: (_parent, args, ctx) => {
      const { filter } = parseInput(pinnedArgsSchema, args);
      return listPinned(ctx.db, ctx.viewer.id, filter);
    },
    // Validated before ctx.db is read, so bad input never opens a connection.
    announcements: (_parent, args, ctx) => {
      const { filter, first, after } = parseInput(feedArgsSchema, args);
      return findFeedPage(ctx.db, ctx.viewer.id, filter, { first, after });
    },
    myAnnouncementDrafts: (_parent, _args, ctx) => listDrafts(ctx.db, ctx.viewer.id),
    // An ID that isn't a UUID can't be a post: null, like any unknown ID.
    announcement: (_parent, { id }, ctx) =>
      idSchema.safeParse(id).success ? findAnnouncement(ctx.db, ctx.viewer, id) : null,
    unreadAnnouncementCount: (_parent, _args, ctx) => countUnread(ctx.db, ctx.viewer.id),
  },

  Mutation: {
    // posts.ts checks in the design's order (the role, NOT_FOUND, FORBIDDEN, CONFLICT, then the
    // input), so the input goes in as sent.
    createAnnouncement: (_parent, args, ctx) => createAnnouncement(ctx.db, ctx.viewer, args),
    updateAnnouncement: (_parent, { id, input }, ctx) =>
      updateAnnouncement(ctx.db, ctx.viewer, postId(id), input),
    publishAnnouncement: (_parent, { id, input, pinned }, ctx) =>
      publishAnnouncement(ctx.db, ctx.viewer, postId(id), { input, pinned }),
    setAnnouncementPinned: (_parent, { id, pinned }, ctx) =>
      setAnnouncementPinned(ctx.db, ctx.viewer, postId(id), pinned),
    markAnnouncementRead: async (_parent, { id }, ctx) => {
      const post = await markAnnouncementRead(ctx.db, ctx.viewer.id, postId(id));
      // isRead in this response must see the new row.
      ctx.loaders.readAnnouncementIdsForViewer.clear(post.id).prime(post.id, true);
      return post;
    },
    markAllAnnouncementsRead: async (_parent, _args, ctx) => {
      const marked = await markAllAnnouncementsRead(ctx.db, ctx.viewer.id);
      ctx.loaders.readAnnouncementIdsForViewer.clearAll();
      return marked;
    },
    deleteAnnouncement: (_parent, { id }, ctx) =>
      deleteAnnouncement(ctx.db, ctx.viewer, postId(id)),
  },

  Announcement: {
    excerpt: (post) => excerpt(post.body),
    // Includes deactivated employees, so a post always has its author. The foreign key means
    // the row exists; the error is only for a broken database.
    author: async (post, _args, ctx) => {
      const author = await ctx.loaders.anyEmployeeById.load(post.authorId);
      if (!author) throw new Error(`Announcement ${post.id} has no author ${post.authorId}`);
      return author;
    },
    publishedAt: (post) => post.publishedAt?.toISOString() ?? null,
    editedAt: (post) => post.editedAt?.toISOString() ?? null,
    updatedAt: (post) => post.updatedAt.toISOString(),
    isPinned: (post) => post.pinnedAt !== null,
    isDraft: (post) => post.publishedAt === null,
    // Your own posts are read without a row; for the rest, one query per request (batched).
    isRead: (post, _args, ctx) =>
      post.authorId === ctx.viewer.id || ctx.loaders.readAnnouncementIdsForViewer.load(post.id),
    canEdit: (post, _args, ctx) => canEdit(ctx.viewer, post),
    canPin: (post, _args, ctx) => canPin(ctx.viewer, post),
    canDelete: (post, _args, ctx) => canDelete(ctx.viewer, post),
  },
} satisfies Resolvers;
