// Writing announcements: create, edit, publish, pin and delete. No GraphQL types here; the resolvers
// pass the arguments as sent. Each change runs in one transaction that locks the post's row, so
// two changes to one post run one after the other.
//
// Checks run in the design's order: a missing post (or someone else's draft) is NOT_FOUND, then
// FORBIDDEN, then the post's state (CONFLICT, including the pin limit), and only then the input
// (BAD_USER_INPUT with fieldErrors). On create the role check comes first, so an employee always
// gets FORBIDDEN whatever they sent.
import { count, eq, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { announcements, MAX_PINNED_ANNOUNCEMENTS, type AnnouncementRow } from '../db/schema';
import { conflict, forbidden, notFound, parseInput } from '../graphql/errors';
import { announcementInputSchema, createAnnouncementSchema, DRAFT_CANT_BE_PINNED } from './input';
import { canCreate, canEdit, canSee, type AnnouncementViewer } from './permissions';

export const CANT_POST = 'Only managers and admins can post announcements.';
export const NOT_FOUND = "We couldn't find that post.";
export const NOT_YOURS = 'You can only change your own posts.';
export const PINS_FULL = 'Three posts are already pinned. Unpin one first.';
export const ALREADY_PUBLISHED = 'This post is already published.';

/**
 * The advisory lock every pin takes, so two pins can't both see a free slot: an arbitrary but
 * fixed key, unique to announcement pins in this database.
 */
export const PIN_LOCK_KEY = 2_404_005;

/** A post's text as the client sent it, not yet trimmed or checked. */
export type RawAnnouncementInput = { title: string; body: string };

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Throws `FORBIDDEN` unless the viewer may post (managers and admins). */
export function assertCanCreate(viewer: AnnouncementViewer): void {
  if (!canCreate(viewer)) throw forbidden(CANT_POST);
}

/**
 * Makes room for one more pin, inside the caller's transaction: takes the pin lock (held until
 * the transaction ends), then counts the pinned posts. Every pin goes through here, so the count
 * can't change before the caller pins. Callers that also lock a post's row lock the row first,
 * so the two locks are always taken in the same order.
 *
 * @throws `CONFLICT` if {@link MAX_PINNED_ANNOUNCEMENTS} posts are already pinned.
 */
export async function lockPinSlot(tx: Tx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${PIN_LOCK_KEY})`);
  const [row] = await tx
    .select({ pinned: count() })
    .from(announcements)
    .where(isNotNull(announcements.pinnedAt));
  if ((row?.pinned ?? 0) >= MAX_PINNED_ANNOUNCEMENTS) throw conflict(PINS_FULL);
}

/**
 * Loads a post and locks its row (`FOR UPDATE`).
 *
 * @throws `NOT_FOUND` if there's no such post or it's someone else's draft, never revealing that
 *   it exists.
 */
async function lockVisible(
  tx: Tx,
  viewer: AnnouncementViewer,
  id: string,
): Promise<AnnouncementRow> {
  const [row] = await tx.select().from(announcements).where(eq(announcements.id, id)).for('update');
  if (!row || !canSee(viewer, row)) throw notFound(NOT_FOUND);
  return row;
}

/**
 * {@link lockVisible}, then checks the viewer may edit or delete the post.
 *
 * @throws `FORBIDDEN` if it's someone else's published post and the viewer isn't an admin.
 */
async function lockForChange(
  tx: Tx,
  viewer: AnnouncementViewer,
  id: string,
): Promise<AnnouncementRow> {
  const row = await lockVisible(tx, viewer, id);
  if (!canEdit(viewer, row)) throw forbidden(NOT_YOURS);
  return row;
}

/**
 * Creates a post by the viewer: a draft, or published now (and pinned, if asked).
 *
 * @param args - As sent: the input, `publish`, and `pinned` (only with publish).
 * @throws `FORBIDDEN` for an employee; `CONFLICT` when publishing pinned with three already
 *   pinned; then `BAD_USER_INPUT` with fieldErrors on `title`, `body` or `pinned`. Nothing is
 *   created on any error.
 */
export async function createAnnouncement(
  db: Db,
  viewer: AnnouncementViewer,
  args: { input: RawAnnouncementInput; publish: boolean; pinned?: boolean | null },
): Promise<AnnouncementRow> {
  assertCanCreate(viewer);
  return db.transaction(async (tx) => {
    // A pinned draft is an input problem, reported below; only a real pin needs a slot.
    if (args.publish && args.pinned) await lockPinSlot(tx);
    const { title, body, publish, pinned } = parseInput(createAnnouncementSchema, {
      ...args.input,
      publish: args.publish,
      pinned: args.pinned,
    });
    const now = new Date();
    const [row] = await tx
      .insert(announcements)
      .values({
        authorId: viewer.id,
        title,
        body,
        publishedAt: publish ? now : null,
        pinnedAt: pinned ? now : null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return row!;
  });
}

/**
 * Changes a post's title and body. On a published post that sets `edited_at` (when either
 * actually changes); a draft's changes aren't edits. The publish time and the pin stay.
 *
 * @throws `NOT_FOUND`, then `FORBIDDEN` (someone else's published post, not an admin), then
 *   `BAD_USER_INPUT` with fieldErrors on `title` or `body`.
 */
export async function updateAnnouncement(
  db: Db,
  viewer: AnnouncementViewer,
  id: string,
  input: RawAnnouncementInput,
): Promise<AnnouncementRow> {
  return db.transaction(async (tx) => {
    const post = await lockForChange(tx, viewer, id);
    const { title, body } = parseInput(announcementInputSchema, input);
    const changed = title !== post.title || body !== post.body;
    const now = new Date();
    const [row] = await tx
      .update(announcements)
      .set({
        title,
        body,
        editedAt: post.publishedAt && changed ? now : post.editedAt,
        updatedAt: now,
      })
      .where(eq(announcements.id, id))
      .returning();
    return row!;
  });
}

/**
 * Publishes the viewer's own draft now, pinned if asked. With `input`, the title and body are
 * saved too, in the same transaction: on any error nothing changes, so the draft keeps its last
 * saved text. Publishing isn't an edit, so `edited_at` stays empty. No read row is written: the
 * author has read their own post.
 *
 * @param args - `input` (optional) and `pinned` (default false), as sent.
 * @throws `NOT_FOUND` (missing, or someone else's draft); `FORBIDDEN` (someone else's published
 *   post, even for an admin: only the author publishes); `CONFLICT` (already published, or
 *   pinning with three pinned); then `BAD_USER_INPUT` with fieldErrors on `title` or `body`.
 */
export async function publishAnnouncement(
  db: Db,
  viewer: AnnouncementViewer,
  id: string,
  args: { input?: RawAnnouncementInput | null; pinned?: boolean | null },
): Promise<AnnouncementRow> {
  return db.transaction(async (tx) => {
    const post = await lockVisible(tx, viewer, id);
    if (post.authorId !== viewer.id) throw forbidden(NOT_YOURS);
    if (post.publishedAt) throw conflict(ALREADY_PUBLISHED);
    const pinned = args.pinned ?? false;
    if (pinned) await lockPinSlot(tx);
    const text = args.input ? parseInput(announcementInputSchema, args.input) : {};
    const now = new Date();
    const [row] = await tx
      .update(announcements)
      .set({ ...text, publishedAt: now, pinnedAt: pinned ? now : null, updatedAt: now })
      .where(eq(announcements.id, id))
      .returning();
    return row!;
  });
}

/**
 * Pins or unpins a post. Pinning an already-pinned post, or unpinning an unpinned one (your own
 * draft included), returns it unchanged, without touching `updated_at`. A real change bumps
 * `updated_at` but isn't an edit (`edited_at` stays), and unpinning returns the post to the feed
 * at its publish time.
 *
 * @throws `NOT_FOUND`, then `FORBIDDEN`, as for {@link updateAnnouncement}; then `CONFLICT` for
 *   pinning your own draft (only published posts are pinned), or pinning with three pinned.
 */
export async function setAnnouncementPinned(
  db: Db,
  viewer: AnnouncementViewer,
  id: string,
  pinned: boolean,
): Promise<AnnouncementRow> {
  return db.transaction(async (tx) => {
    const post = await lockForChange(tx, viewer, id);
    // Already as asked: nothing changes, not even updated_at. A draft is never pinned, so
    // unpinning one lands here too.
    if ((post.pinnedAt !== null) === pinned) return post;
    if (!post.publishedAt) throw conflict(DRAFT_CANT_BE_PINNED);
    if (pinned) await lockPinSlot(tx);
    const now = new Date();
    const [row] = await tx
      .update(announcements)
      .set({ pinnedAt: pinned ? now : null, updatedAt: now })
      .where(eq(announcements.id, id))
      .returning();
    return row!;
  });
}

/**
 * Deletes a post, and with it everyone's reads (the foreign key cascades).
 *
 * @returns The deleted post's ID.
 * @throws `NOT_FOUND`, then `FORBIDDEN`, as for {@link updateAnnouncement}.
 */
export async function deleteAnnouncement(
  db: Db,
  viewer: AnnouncementViewer,
  id: string,
): Promise<string> {
  return db.transaction(async (tx) => {
    await lockForChange(tx, viewer, id);
    await tx.delete(announcements).where(eq(announcements.id, id));
    return id;
  });
}
