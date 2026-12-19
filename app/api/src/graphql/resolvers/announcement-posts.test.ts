// The announcement mutations through GraphQL, signed in as the demo users: the design's flows for
// Jordan, Priya and Sam, and every row of the rules table (the error code, message and field
// errors a client sees). Every test runs in a transaction that is rolled back. The rules
// themselves are tested in announcements/input.test.ts and posts.test.ts.
import assert from 'node:assert';
import { describe, expect, it } from 'vitest';
import { config } from '../../config';
import { getDb, type Db } from '../../db/client';
import { seedId } from '../../db/seed/build';
import { buildContext } from '../context';
import { createApolloServer } from '../server';

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

/** Runs `body` against a transaction that is always rolled back. */
async function withRollback(body: (db: Db) => Promise<void>): Promise<void> {
  await expect(
    getDb().transaction(async (tx) => {
      await body(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

type Result = {
  data?: Record<string, unknown> | null;
  errors?: readonly { message: string; extensions?: Record<string, unknown> }[];
};

/** Runs an operation as a demo user against `db`. */
async function as(
  db: Db,
  username: string,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<Result> {
  const response = await createApolloServer().executeOperation(
    { query, variables },
    { contextValue: await buildContext({ username }, db) },
  );
  assert(response.body.kind === 'single');
  return response.body.singleResult;
}

/** The data of an operation that must succeed. */
async function ok<T>(db: Db, username: string, query: string, variables = {}): Promise<T> {
  const result = await as(db, username, query, variables);
  expect(result.errors).toBeUndefined();
  return result.data as T;
}

/** The one error of an operation that must fail. */
async function failure(db: Db, username: string, query: string, variables = {}) {
  const result = await as(db, username, query, variables);
  expect(result.errors).toHaveLength(1);
  return result.errors![0]!;
}

const FIELDS = 'id title body isDraft isPinned isRead editedAt publishedAt canEdit canPin';

type Post = {
  id: string;
  title: string;
  body: string;
  isDraft: boolean;
  isPinned: boolean;
  isRead: boolean;
  editedAt: string | null;
  publishedAt: string | null;
  canEdit: boolean;
  canPin: boolean;
};

const CREATE = `mutation ($input: AnnouncementInput!, $publish: Boolean!, $pinned: Boolean) {
  createAnnouncement(input: $input, publish: $publish, pinned: $pinned) { ${FIELDS} }
}`;
const UPDATE = `mutation ($id: ID!, $input: AnnouncementInput!) {
  updateAnnouncement(id: $id, input: $input) { ${FIELDS} }
}`;
const PUBLISH = `mutation ($id: ID!, $input: AnnouncementInput, $pinned: Boolean) {
  publishAnnouncement(id: $id, input: $input, pinned: $pinned) { ${FIELDS} }
}`;
const DELETE = `mutation ($id: ID!) { deleteAnnouncement(id: $id) }`;
const ONE = `query ($id: ID!) { announcement(id: $id) { ${FIELDS} } }`;
const DRAFTS = `{ myAnnouncementDrafts { id title } }`;

const input = { title: 'Team lunch on Friday', body: 'Pizza at **noon**.' };
const post = (key: string) => seedId('announcement', key);

const SAM = 'demo-employee';
const JORDAN = 'demo-manager';
const PRIYA = 'demo-admin';

describe.runIf(config.DATABASE_URL)('announcement mutations (against the local database)', () => {
  it('lets Jordan create a draft, find it in drafts and edit it, unseen by others', () =>
    withRollback(async (db) => {
      const { createAnnouncement: draft } = await ok<{ createAnnouncement: Post }>(
        db,
        JORDAN,
        CREATE,
        { input: { title: '  Offsite plans ', body: ' Draft text ' }, publish: false },
      );
      expect(draft).toMatchObject({
        title: 'Offsite plans',
        body: 'Draft text',
        isDraft: true,
        isPinned: false,
        isRead: true,
        publishedAt: null,
        canEdit: true,
        canPin: false,
      });
      const drafts = await ok<{ myAnnouncementDrafts: { id: string }[] }>(db, JORDAN, DRAFTS);
      expect(drafts.myAnnouncementDrafts.map((d) => d.id)).toContain(draft.id);

      const { updateAnnouncement: edited } = await ok<{ updateAnnouncement: Post }>(
        db,
        JORDAN,
        UPDATE,
        { id: draft.id, input },
      );
      expect(edited).toMatchObject({ ...input, isDraft: true, editedAt: null });

      for (const other of [SAM, PRIYA]) {
        expect(await ok(db, other, ONE, { id: draft.id })).toEqual({ announcement: null });
      }

      // Publish it pinned: Sam then sees it pinned and unread.
      const { publishAnnouncement: published } = await ok<{ publishAnnouncement: Post }>(
        db,
        JORDAN,
        PUBLISH,
        { id: draft.id, pinned: true },
      );
      expect(published).toMatchObject({
        ...input,
        isDraft: false,
        isPinned: true,
        isRead: true,
        editedAt: null,
      });
      const sam = await ok<{
        pinnedAnnouncements: { id: string; isRead: boolean }[];
        unreadAnnouncementCount: number;
      }>(db, SAM, `{ pinnedAnnouncements { id isRead } unreadAnnouncementCount }`);
      expect(sam.pinnedAnnouncements[0]).toEqual({ id: draft.id, isRead: false });
      expect(sam.unreadAnnouncementCount).toBe(4);
    }));

  it('publishes an edited draft in one call, all or nothing', () =>
    withRollback(async (db) => {
      const id = post('offsite-draft');
      const before = await ok<{ announcement: Post }>(db, JORDAN, ONE, { id });

      // At the pin limit: CONFLICT, and the draft keeps its saved text.
      await ok(db, PRIYA, CREATE, { input, publish: true, pinned: true });
      expect(
        await failure(db, JORDAN, PUBLISH, {
          id,
          input: { title: 'New', body: 'New' },
          pinned: true,
        }),
      ).toMatchObject({
        message: 'Three posts are already pinned. Unpin one first.',
        extensions: { code: 'CONFLICT' },
      });
      expect(await ok(db, JORDAN, ONE, { id })).toEqual(before);

      // Unpinned, the edit and the publish land together.
      const { publishAnnouncement: published } = await ok<{ publishAnnouncement: Post }>(
        db,
        JORDAN,
        PUBLISH,
        { id, input: { title: ' New ', body: 'New' } },
      );
      expect(published).toMatchObject({
        title: 'New',
        body: 'New',
        isDraft: false,
        isPinned: false,
      });
    }));

  it("lets Priya edit and delete Jordan's published post, but not reach his draft", () =>
    withRollback(async (db) => {
      const { updateAnnouncement: edited } = await ok<{ updateAnnouncement: Post }>(
        db,
        PRIYA,
        UPDATE,
        { id: post('gateway-migration'), input },
      );
      expect(edited.editedAt).not.toBeNull();
      expect(await ok(db, PRIYA, DELETE, { id: post('gateway-migration') })).toEqual({
        deleteAnnouncement: post('gateway-migration'),
      });
      expect(await ok(db, SAM, ONE, { id: post('gateway-migration') })).toEqual({
        announcement: null,
      });

      for (const operation of [UPDATE, DELETE]) {
        expect(
          await failure(db, PRIYA, operation, { id: post('offsite-draft'), input }),
        ).toMatchObject({
          message: "We couldn't find that post.",
          extensions: { code: 'NOT_FOUND' },
        });
      }
    }));

  describe('the rules table', () => {
    it('an employee creating: FORBIDDEN, even with invalid input', () =>
      withRollback(async (db) => {
        for (const variables of [
          { input, publish: true },
          { input: { title: '', body: '' }, publish: false, pinned: true },
        ]) {
          expect(await failure(db, SAM, CREATE, variables)).toMatchObject({
            message: 'Only managers and admins can post announcements.',
            extensions: { code: 'FORBIDDEN' },
          });
        }
      }));

    it.each<[string, Record<string, string>, Record<string, string>]>([
      ['an empty title', { title: ' ', body: 'x' }, { title: 'Add a title.' }],
      [
        'a long title',
        { title: 'x'.repeat(121), body: 'x' },
        { title: 'Keep the title to 120 characters or fewer.' },
      ],
      ['an empty body', { title: 'x', body: '\n' }, { body: 'Write something.' }],
      [
        'a long body',
        { title: 'x', body: 'x'.repeat(10_001) },
        { body: 'Keep the post to 10,000 characters or fewer.' },
      ],
    ])('%s: BAD_USER_INPUT with field errors, on create and update', (_name, bad, fieldErrors) =>
      withRollback(async (db) => {
        const create = await failure(db, JORDAN, CREATE, { input: bad, publish: true });
        const update = await failure(db, JORDAN, UPDATE, {
          id: post('gateway-migration'),
          input: bad,
        });
        for (const error of [create, update]) {
          expect(error).toMatchObject({
            message: Object.values(fieldErrors)[0],
            extensions: { code: 'BAD_USER_INPUT', fieldErrors },
          });
        }
      }),
    );

    it('bad input on publish: BAD_USER_INPUT, and the draft is unchanged', () =>
      withRollback(async (db) => {
        const id = post('offsite-draft');
        const before = await ok(db, JORDAN, ONE, { id });
        expect(
          await failure(db, JORDAN, PUBLISH, { id, input: { title: 'x', body: ' ' } }),
        ).toMatchObject({
          message: 'Write something.',
          extensions: { code: 'BAD_USER_INPUT', fieldErrors: { body: 'Write something.' } },
        });
        expect(await ok(db, JORDAN, ONE, { id })).toEqual(before);
      }));

    it('pinned without publishing: BAD_USER_INPUT on pinned', () =>
      withRollback(async (db) => {
        expect(
          await failure(db, JORDAN, CREATE, { input, publish: false, pinned: true }),
        ).toMatchObject({
          message: "Drafts can't be pinned. Publish it to pin it.",
          extensions: {
            code: 'BAD_USER_INPUT',
            fieldErrors: { pinned: "Drafts can't be pinned. Publish it to pin it." },
          },
        });
      }));

    it('pinning at create with three pinned: CONFLICT, and nothing is created', () =>
      withRollback(async (db) => {
        await ok(db, PRIYA, CREATE, { input, publish: true, pinned: true });
        expect(
          await failure(db, JORDAN, CREATE, {
            input: { ...input, title: 'Fourth' },
            publish: true,
            pinned: true,
          }),
        ).toMatchObject({
          message: 'Three posts are already pinned. Unpin one first.',
          extensions: { code: 'CONFLICT' },
        });
        const feed = await ok<{ pinnedAnnouncements: { title: string }[] }>(
          db,
          SAM,
          `{ pinnedAnnouncements { title } }`,
        );
        expect(feed.pinnedAnnouncements.map((p) => p.title)).not.toContain('Fourth');
        expect(feed.pinnedAnnouncements).toHaveLength(3);
      }));

    it('pinning at publish with three pinned: CONFLICT, and it stays a draft', () =>
      withRollback(async (db) => {
        await ok(db, PRIYA, CREATE, { input, publish: true, pinned: true });
        expect(
          await failure(db, JORDAN, PUBLISH, { id: post('offsite-draft'), pinned: true }),
        ).toMatchObject({
          message: 'Three posts are already pinned. Unpin one first.',
          extensions: { code: 'CONFLICT' },
        });
        const drafts = await ok<{ myAnnouncementDrafts: { id: string }[] }>(db, JORDAN, DRAFTS);
        expect(drafts.myAnnouncementDrafts.map((d) => d.id)).toEqual([post('offsite-draft')]);
      }));

    it.each([
      ['a missing post', seedId('announcement', 'nothing')],
      ['an ID that is not a UUID', 'gateway-migration'],
      ["someone else's draft", post('offsite-draft')],
    ])('editing, publishing or deleting %s: NOT_FOUND', (_name, id) =>
      withRollback(async (db) => {
        for (const [username, operation] of [
          [SAM, UPDATE],
          [SAM, PUBLISH],
          [SAM, DELETE],
          [PRIYA, UPDATE],
          [PRIYA, PUBLISH],
          [PRIYA, DELETE],
        ] as const) {
          expect(await failure(db, username, operation, { id, input })).toMatchObject({
            message: "We couldn't find that post.",
            extensions: { code: 'NOT_FOUND' },
          });
        }
      }),
    );

    it("publishing someone else's published post: FORBIDDEN, even as an admin", () =>
      withRollback(async (db) => {
        for (const username of [SAM, PRIYA]) {
          expect(
            await failure(db, username, PUBLISH, { id: post('gateway-migration') }),
          ).toMatchObject({
            message: 'You can only change your own posts.',
            extensions: { code: 'FORBIDDEN' },
          });
        }
      }));

    it('publishing a post that is already published: CONFLICT', () =>
      withRollback(async (db) => {
        expect(await failure(db, JORDAN, PUBLISH, { id: post('gateway-migration') })).toMatchObject(
          {
            message: 'This post is already published.',
            extensions: { code: 'CONFLICT' },
          },
        );
      }));

    it("editing or deleting someone else's published post as a non-admin: FORBIDDEN", () =>
      withRollback(async (db) => {
        for (const [username, operation] of [
          [SAM, UPDATE],
          [SAM, DELETE],
          [JORDAN, UPDATE],
          [JORDAN, DELETE],
        ] as const) {
          expect(
            await failure(db, username, operation, { id: post('q1-planning'), input }),
          ).toMatchObject({
            message: 'You can only change your own posts.',
            extensions: { code: 'FORBIDDEN' },
          });
        }
      }));
  });

  describe('pinning and reading', () => {
    const PIN = `mutation ($id: ID!, $pinned: Boolean!) {
      setAnnouncementPinned(id: $id, pinned: $pinned) { ${FIELDS} }
    }`;
    const READ = `mutation ($id: ID!) { markAnnouncementRead(id: $id) { id isRead } }`;
    const COUNT = `{ unreadAnnouncementCount }`;

    it('pins and unpins; a fourth pin is CONFLICT', () =>
      withRollback(async (db) => {
        const pinned = await ok<{ setAnnouncementPinned: Post }>(db, JORDAN, PIN, {
          id: post('gateway-migration'),
          pinned: true,
        });
        expect(pinned.setAnnouncementPinned).toMatchObject({ isPinned: true, editedAt: null });
        expect(
          await failure(db, PRIYA, PIN, { id: post('q1-planning'), pinned: true }),
        ).toMatchObject({
          message: 'Three posts are already pinned. Unpin one first.',
          extensions: { code: 'CONFLICT' },
        });
        const unpinned = await ok<{ setAnnouncementPinned: Post }>(db, PRIYA, PIN, {
          id: post('gateway-migration'),
          pinned: false,
        });
        expect(unpinned.setAnnouncementPinned.isPinned).toBe(false);
      }));

    it.each([
      ['a missing post', SAM, seedId('announcement', 'nothing'), 'NOT_FOUND'],
      ['an ID that is not a UUID', PRIYA, 'nope', 'NOT_FOUND'],
      ["someone else's draft", PRIYA, post('offsite-draft'), 'NOT_FOUND'],
      ["someone else's post, as a non-admin", SAM, post('gateway-migration'), 'FORBIDDEN'],
      ['your own draft', JORDAN, post('offsite-draft'), 'CONFLICT'],
    ])('pinning %s: %s', (_name, username, id, code) =>
      withRollback(async (db) => {
        expect(await failure(db, username, PIN, { id, pinned: true })).toMatchObject({
          extensions: { code },
        });
      }),
    );

    it('marks everything read: the unread count, then 0; every isRead is true', () =>
      withRollback(async (db) => {
        const ALL = `mutation { markAllAnnouncementsRead }`;
        expect(await ok(db, SAM, ALL)).toEqual({ markAllAnnouncementsRead: 3 });
        expect(await ok(db, SAM, COUNT)).toEqual({ unreadAnnouncementCount: 0 });
        const feed = await ok<{
          pinnedAnnouncements: { isRead: boolean }[];
          announcements: { edges: { node: { isRead: boolean } }[] };
        }>(
          db,
          SAM,
          `{ pinnedAnnouncements { isRead } announcements(first: 50) { edges { node { isRead } } } }`,
        );
        const flags = [
          ...feed.pinnedAnnouncements,
          ...feed.announcements.edges.map((edge) => edge.node),
        ].map((post) => post.isRead);
        expect(flags).toHaveLength(13); // 2 pinned and 11 latest, one by a former employee
        expect(flags.every(Boolean)).toBe(true);
        expect(await ok(db, SAM, ALL)).toEqual({ markAllAnnouncementsRead: 0 });
        expect(await ok(db, JORDAN, ALL)).toEqual({ markAllAnnouncementsRead: 2 });
        expect(await ok(db, PRIYA, ALL)).toEqual({ markAllAnnouncementsRead: 1 });
      }));

    it('unpinning your own draft succeeds without change', () =>
      withRollback(async (db) => {
        const before = await ok(db, JORDAN, ONE, { id: post('offsite-draft') });
        const result = await ok<{ setAnnouncementPinned: Post }>(db, JORDAN, PIN, {
          id: post('offsite-draft'),
          pinned: false,
        });
        expect(result.setAnnouncementPinned).toMatchObject({ isDraft: true, isPinned: false });
        expect(await ok(db, JORDAN, ONE, { id: post('offsite-draft') })).toEqual(before);
      }));

    it('marks a post read: isRead is true in the response and the count drops by one', () =>
      withRollback(async (db) => {
        const result = await ok<{ markAnnouncementRead: { id: string; isRead: boolean } }>(
          db,
          SAM,
          READ,
          { id: post('q1-planning') },
        );
        expect(result.markAnnouncementRead).toEqual({ id: post('q1-planning'), isRead: true });

        // Priya hasn't read Q1 planning. In one request, a no-op unpin loads her isRead (false)
        // first; marking it read must not leave that value stale.
        const both = await ok<{ before: { isRead: boolean }; after: { isRead: boolean } }>(
          db,
          PRIYA,
          `mutation ($id: ID!) {
            before: setAnnouncementPinned(id: $id, pinned: false) { isRead }
            after: markAnnouncementRead(id: $id) { isRead }
          }`,
          { id: post('q1-planning') },
        );
        expect(both).toEqual({ before: { isRead: false }, after: { isRead: true } });
        expect(await ok(db, SAM, COUNT)).toEqual({ unreadAnnouncementCount: 2 });
        await ok(db, SAM, READ, { id: post('q1-planning') });
        expect(await ok(db, SAM, COUNT)).toEqual({ unreadAnnouncementCount: 2 });
        const one = await ok<{ announcement: Post }>(db, SAM, ONE, { id: post('q1-planning') });
        expect(one.announcement.isRead).toBe(true);
      }));

    it.each([
      ['a missing post', seedId('announcement', 'nothing')],
      ['an ID that is not a UUID', 'nope'],
      ['a draft, even your own', post('offsite-draft')],
    ])('marking %s read: NOT_FOUND', (_name, id) =>
      withRollback(async (db) => {
        for (const username of [SAM, JORDAN]) {
          expect(await failure(db, username, READ, { id })).toMatchObject({
            message: "We couldn't find that post.",
            extensions: { code: 'NOT_FOUND' },
          });
        }
      }),
    );
  });
});
