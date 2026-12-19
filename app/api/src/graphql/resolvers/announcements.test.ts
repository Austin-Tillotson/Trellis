// The announcement queries through GraphQL, signed in as the demo users: what each sees, isRead
// and the permission fields, argument errors, deactivated authors, and the number of SQL
// statements a feed page costs. The feed logic itself is tested in announcements/feed.test.ts.
import assert from 'node:assert';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { config } from '../../config';
import { getDb, type Db } from '../../db/client';
import * as schema from '../../db/schema';
import { seedId } from '../../db/seed/build';
import { buildContext, type GraphQLContext } from '../context';
import { createApolloServer } from '../server';

/**
 * A context whose database throws if touched: proves bad input is rejected before any query. A
 * class, because Apollo copies the context keeping its prototype (a plain getter would run then).
 */
class NoDb {
  get db(): never {
    throw new Error('database should not be used');
  }
}
const noDbContext = new NoDb() as unknown as GraphQLContext;

async function execute(
  query: string,
  variables: Record<string, unknown>,
  contextValue: GraphQLContext,
) {
  const response = await createApolloServer().executeOperation(
    { query, variables },
    { contextValue },
  );
  assert(response.body.kind === 'single');
  return response.body.singleResult;
}

/** Runs a query as a demo user against `db`, expecting no errors. */
async function as<T>(
  username: string,
  query: string,
  variables: Record<string, unknown> = {},
  db: Db = getDb(),
): Promise<T> {
  const result = await execute(query, variables, await buildContext({ username }, db));
  expect(result.errors).toBeUndefined();
  return result.data as T;
}

type Post = {
  id: string;
  title: string;
  isRead: boolean;
  isPinned: boolean;
  isDraft: boolean;
  canEdit: boolean;
  canPin: boolean;
  canDelete: boolean;
};

const POST_FIELDS = 'id title isRead isPinned isDraft canEdit canPin canDelete';

const FEED = `query ($filter: AnnouncementFilter, $first: Int, $after: String) {
  pinnedAnnouncements(filter: $filter) { ${POST_FIELDS} }
  announcements(filter: $filter, first: $first, after: $after) {
    edges { cursor node { ${POST_FIELDS} } }
    pageInfo { hasNextPage endCursor }
  }
  unreadAnnouncementCount
}`;

type Feed = {
  pinnedAnnouncements: Post[];
  announcements: {
    edges: { cursor: string; node: Post }[];
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
  };
  unreadAnnouncementCount: number;
};

const ONE = `query ($id: ID!) {
  announcement(id: $id) {
    ${POST_FIELDS} body excerpt publishedAt editedAt updatedAt
    author { displayName department { name } }
  }
}`;

type One = {
  announcement:
    | (Post & {
        body: string;
        excerpt: string;
        publishedAt: string | null;
        editedAt: string | null;
        updatedAt: string;
        author: { displayName: string; department: { name: string } };
      })
    | null;
};

const postId = (key: string) => seedId('announcement', key);

describe('announcement argument errors', () => {
  it.each([
    [{ first: 0 }, 'first', '"first" must be between 1 and 50.'],
    [{ first: 51 }, 'first', '"first" must be between 1 and 50.'],
    [{ after: 'not-a-cursor!' }, 'after', 'Invalid cursor'],
  ])(
    '%j gives BAD_USER_INPUT on %s, without touching the database',
    async (variables, field, message) => {
      const result = await execute(
        `query ($first: Int, $after: String) {
          announcements(first: $first, after: $after) { edges { cursor } }
        }`,
        variables,
        noDbContext,
      );
      expect(result.errors).toHaveLength(1);
      expect(result.errors?.[0]).toMatchObject({
        message,
        extensions: { code: 'BAD_USER_INPUT', fieldErrors: { [field]: message } },
      });
    },
  );

  it('gives null for an ID that is not a UUID, without touching the database', async () => {
    const result = await execute(ONE, { id: 'holiday-schedule' }, noDbContext);
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ announcement: null });
  });
});

describe.runIf(config.DATABASE_URL)('announcement queries (against the local database)', () => {
  it('shows Sam two pinned posts, then the latest, with what they have read', async () => {
    const data = await as<Feed>('demo-employee', FEED);
    expect(data.pinnedAnnouncements.map((p) => [p.title, p.isPinned, p.isRead])).toEqual([
      ['Holiday schedule & office closures', true, false],
      ['Benefits enrollment reminder', true, true],
    ]);
    const latest = data.announcements.edges.map((edge) => edge.node);
    // Ten current posts, and a former employee's older one.
    expect(latest).toHaveLength(11);
    expect(latest.filter((p) => !p.isRead).map((p) => p.title)).toEqual([
      'Q1 planning kick-off next Monday',
      'New expense tool launches next week',
    ]);
    expect(data.announcements.pageInfo.hasNextPage).toBe(false);
    expect(data.unreadAnnouncementCount).toBe(3);
    // Sam can't change anything, and nothing here is a draft.
    for (const post of [...data.pinnedAnnouncements, ...latest]) {
      expect([post.isDraft, post.canEdit, post.canPin, post.canDelete]).toEqual([
        false,
        false,
        false,
        false,
      ]);
    }
  });

  it('pages with first: 5, and filters to Unread', async () => {
    const first = await as<Feed>('demo-employee', FEED, { first: 5 });
    expect(first.announcements.edges).toHaveLength(5);
    expect(first.announcements.pageInfo.hasNextPage).toBe(true);
    const next = await as<Feed>('demo-employee', FEED, {
      first: 5,
      after: first.announcements.pageInfo.endCursor,
    });
    expect(next.announcements.edges).toHaveLength(5);
    expect(next.announcements.pageInfo.hasNextPage).toBe(true);
    const last = await as<Feed>('demo-employee', FEED, {
      first: 5,
      after: next.announcements.pageInfo.endCursor,
    });
    expect(last.announcements.edges).toHaveLength(1);
    expect(last.announcements.pageInfo.hasNextPage).toBe(false);
    const ids = [first, next, last].flatMap((page) =>
      page.announcements.edges.map((e) => e.node.id),
    );
    expect(new Set(ids).size).toBe(11);

    const unread = await as<Feed>('demo-employee', FEED, { filter: 'UNREAD' });
    expect(unread.pinnedAnnouncements.map((p) => p.title)).toEqual([
      'Holiday schedule & office closures',
    ]);
    expect(unread.announcements.edges).toHaveLength(2);
  });

  it("gives Jordan's draft to Jordan only", async () => {
    const id = postId('offsite-draft');
    for (const username of ['demo-employee', 'demo-admin']) {
      expect(await as<One>(username, ONE, { id })).toEqual({ announcement: null });
      const drafts = await as<{ myAnnouncementDrafts: Post[] }>(
        username,
        `{ myAnnouncementDrafts { id } }`,
      );
      expect(drafts.myAnnouncementDrafts).toEqual([]);
    }
    const { announcement } = await as<One>('demo-manager', ONE, { id });
    expect(announcement).toMatchObject({
      title: 'Q1 engineering offsite: save the date',
      isDraft: true,
      isRead: true,
      isPinned: false,
      publishedAt: null,
      canEdit: true,
      canPin: false,
      canDelete: true,
    });
    expect(Date.parse(announcement!.updatedAt)).not.toBeNaN();
    const drafts = await as<{ myAnnouncementDrafts: Post[] }>(
      'demo-manager',
      `{ myAnnouncementDrafts { ${POST_FIELDS} } }`,
    );
    expect(drafts.myAnnouncementDrafts.map((p) => p.id)).toEqual([id]);
  });

  it('gives a post its body, excerpt, times and author', async () => {
    const { announcement } = await as<One>('demo-employee', ONE, {
      id: postId('holiday-schedule'),
    });
    expect(announcement).toMatchObject({
      author: { displayName: 'Priya Shah', department: { name: 'People Ops' } },
      isPinned: true,
      isRead: false,
    });
    expect(announcement!.body).toContain('## Before the break');
    expect(announcement!.excerpt).toMatch(/^The office is closed on company holidays/);
    expect(announcement!.excerpt).not.toContain('](');
    expect(Date.parse(announcement!.editedAt!)).toBeGreaterThan(
      Date.parse(announcement!.publishedAt!),
    );
  });

  it('lets authors and admins change published posts, and only authors their drafts', async () => {
    const flags = async (username: string, key: string) => {
      const { announcement } = await as<One>(username, ONE, { id: postId(key) });
      return announcement && [announcement.canEdit, announcement.canPin, announcement.canDelete];
    };
    expect(await flags('demo-manager', 'gateway-migration')).toEqual([true, true, true]);
    expect(await flags('demo-admin', 'gateway-migration')).toEqual([true, true, true]);
    expect(await flags('demo-employee', 'gateway-migration')).toEqual([false, false, false]);
    // Jordan is a manager, but this is Marcus's post.
    expect(await flags('demo-manager', 'q1-planning')).toEqual([false, false, false]);
    // Your own posts count as read, with no read row.
    const own = await as<One>('demo-manager', ONE, { id: postId('gateway-migration') });
    expect(own.announcement?.isRead).toBe(true);
  });

  it("still shows a deactivated author's posts, with their name", async () => {
    await expect(
      getDb().transaction(async (tx) => {
        await tx.execute(
          sql`update employees set is_active = false, deactivated_at = now() where id = ${seedId('employee', 'marcus')}`,
        );
        const { announcement } = await as<One>(
          'demo-employee',
          ONE,
          { id: postId('q1-planning') },
          tx,
        );
        expect(announcement?.author.displayName).toBe('Marcus Lee');
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
  });

  describe('SQL statements per feed page', () => {
    // A separate Drizzle instance whose logger counts every statement it sends.
    let count = 0;
    const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 1 });
    const countingDb = drizzle(pool, { schema, logger: { logQuery: () => void count++ } }) as Db;
    afterAll(() => pool.end());

    const PAGE = `query ($first: Int) {
      announcements(first: $first) {
        edges { node { id excerpt isRead canEdit author { displayName department { name } } } }
      }
    }`;

    async function statementsFor(first: number) {
      const contextValue = await buildContext({ username: 'demo-employee' }, countingDb);
      count = 0; // Don't count the viewer lookup.
      const result = await execute(PAGE, { first }, contextValue);
      expect(result.errors).toBeUndefined();
      const edges = (result.data as { announcements: { edges: unknown[] } }).announcements.edges;
      return { edges: edges.length, statements: count };
    }

    it("doesn't grow with the page size", async () => {
      const two = await statementsFor(2);
      const ten = await statementsFor(10);
      expect(two.edges).toBe(2);
      expect(ten.edges).toBe(10);
      // The page, the read state, the authors and their departments: one each.
      expect(ten.statements).toBe(4);
      expect(two.statements).toBe(ten.statements);
    });
  });
});
