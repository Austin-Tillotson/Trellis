// Unit tests for the announcement seed builders: the posts' times and checks, and who has read
// what. Built for fixed days, so the results never depend on when the tests run.
import { describe, expect, it } from 'vitest';
import { atCompanyTime } from '../../time-off/company-date';
import { MAX_ANNOUNCEMENT_TITLE_LENGTH, MAX_PINNED_ANNOUNCEMENTS } from '../schema';
import {
  buildAnnouncementReadRows,
  buildAnnouncementRows,
  buildEmployeeRows,
  deactivatedAtFor,
  seedAgoTime,
  seedId,
} from './build';
import { DEMO_UNREAD, seedAnnouncements, type SeedAnnouncement } from './data/announcements';
import { seedEmployees } from './data/employees';

/** A Monday in December (Denver is UTC-7), and a day in July (UTC-6). */
const TODAY = '2026-12-14';
const SUMMER = '2027-07-14';

const posts = (today = TODAY, list: readonly SeedAnnouncement[] = seedAnnouncements) =>
  buildAnnouncementRows(list, buildEmployeeRows(seedEmployees, today), today);
/** Who still works here: everyone but the former employees. */
const active = seedEmployees.filter((e) => e.deactivatedDaysAgo === undefined);
const reads = (today = TODAY, list: readonly SeedAnnouncement[] = seedAnnouncements) =>
  buildAnnouncementReadRows(list, posts(today, list), { today, employees: seedEmployees });

const postId = (key: string) => seedId('announcement', key);
const personId = (key: string) => seedId('employee', key);
const row = (key: string, today = TODAY) => posts(today).find((r) => r.id === postId(key))!;

/** A valid published post by Jordan, changed as a test needs. */
const sample = (change: Partial<SeedAnnouncement> = {}): SeedAnnouncement => ({
  key: 'sample',
  author: 'jordan',
  title: 'Sample',
  body: 'Hello.',
  published: { daysAgo: 1, at: [9, 0] },
  ...change,
});

/** The published posts `person` didn't write and hasn't read, by key. */
function unreadFor(person: string, today = TODAY): string[] {
  const read = new Set(
    reads(today)
      .filter((r) => r.employeeId === personId(person))
      .map((r) => r.announcementId),
  );
  return seedAnnouncements
    .filter((p) => p.published && p.author !== person && !read.has(postId(p.key)))
    .map((p) => p.key);
}

describe('seedAgoTime', () => {
  it('places days-ago offsets at a Denver time on an earlier day, in winter and summer', () => {
    expect(seedAgoTime({ daysAgo: 5, at: [10, 0] }, TODAY)).toEqual(
      new Date('2026-12-09T17:00:00Z'),
    );
    expect(seedAgoTime({ daysAgo: 1, at: [16, 15] }, SUMMER)).toEqual(
      new Date('2027-07-13T22:15:00Z'),
    );
  });

  it('counts hours-ago offsets back from the start of the seed day in Denver', () => {
    // 00:00 Denver on Dec 14 is 07:00 UTC.
    expect(seedAgoTime({ hoursAgo: 4 }, TODAY)).toEqual(new Date('2026-12-14T03:00:00Z'));
    expect(seedAgoTime({ hoursAgo: 4 }, SUMMER)).toEqual(new Date('2027-07-14T02:00:00Z'));
  });

  it.each([
    [{ hoursAgo: 0 }, /hoursAgo/],
    [{ hoursAgo: 1.5 }, /hoursAgo/],
    [{ daysAgo: 0, at: [9, 0] as const }, /daysAgo/],
    [{ daysAgo: 2, at: [24, 0] as const }, /time of day/],
    [{ daysAgo: 2, at: [9, 60] as const }, /time of day/],
  ])('rejects %j', (ago, message) => {
    expect(() => seedAgoTime(ago, TODAY)).toThrow(message);
  });
});

describe('buildAnnouncementRows', () => {
  it('gives about 12 published posts and 1 draft, with stable IDs', () => {
    const rows = posts();
    expect(rows.filter((r) => r.publishedAt)).toHaveLength(13);
    expect(rows.filter((r) => !r.publishedAt).map((r) => r.id)).toEqual([postId('offsite-draft')]);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  });

  it('gives identical rows for the same day, and moves with the day', () => {
    expect(posts()).toEqual(posts());
    const later = row('q1-planning', '2026-12-15').publishedAt!;
    expect(later.getTime() - row('q1-planning').publishedAt!.getTime()).toBe(24 * 60 * 60_000);
  });

  it('puts every time before the start of the seed day, for any day', () => {
    for (const today of [TODAY, SUMMER, '2027-03-14', '2027-11-07']) {
      const dayStart = atCompanyTime(today, 0, 0);
      for (const r of posts(today)) {
        for (const time of [r.publishedAt, r.pinnedAt, r.editedAt, r.createdAt, r.updatedAt]) {
          if (time) expect(time < dayStart).toBe(true);
        }
      }
    }
  });

  it('pins the holiday schedule and the benefits reminder, the holiday schedule last', () => {
    const pinned = posts()
      .filter((r) => r.pinnedAt)
      .toSorted((a, b) => b.pinnedAt!.getTime() - a.pinnedAt!.getTime())
      .map((r) => r.id);
    expect(pinned).toEqual([postId('holiday-schedule'), postId('benefits-enrollment')]);
  });

  it('marks the holiday schedule as edited a day after posting', () => {
    const holiday = row('holiday-schedule');
    expect(holiday.authorId).toBe(personId('priya'));
    expect(holiday.editedAt!.getTime() - holiday.publishedAt!.getTime()).toBeGreaterThan(
      24 * 60 * 60_000,
    );
    expect(holiday.updatedAt).toEqual(holiday.editedAt);
    expect(holiday.body).toMatch(/^## /m);
    expect(holiday.body).toMatch(/^\| --- \|/m);
    expect(holiday.body).toContain('](/time-off)');
  });

  it("keeps Jordan's draft a draft: unpublished, unpinned, unedited", () => {
    const draft = row('offsite-draft');
    expect(draft).toMatchObject({
      authorId: personId('jordan'),
      publishedAt: null,
      pinnedAt: null,
      editedAt: null,
    });
    expect(draft.createdAt! < draft.updatedAt!).toBe(true);
  });

  it('gives Jordan a published post of their own', () => {
    expect(row('gateway-migration')).toMatchObject({
      authorId: personId('jordan'),
      pinnedAt: null,
    });
  });

  it("spreads posts over the last six weeks, but for the former employee's older one", () => {
    const formerPost = postId('west-region-wins');
    const times = posts()
      .flatMap((r) => (r.publishedAt && r.id !== formerPost ? [r.publishedAt.getTime()] : []))
      .toSorted((a, b) => a - b);
    const dayStart = atCompanyTime(TODAY, 0, 0).getTime();
    expect(dayStart - times[0]!).toBeLessThanOrEqual(42 * 24 * 60 * 60_000);
    expect(dayStart - times.at(-1)!).toBeLessThan(24 * 60 * 60_000);
  });

  it.each<[string, Partial<SeedAnnouncement>, RegExp]>([
    ['an unknown author', { author: 'nobody' }, /unknown author "nobody"/],
    ['an author who is an employee', { author: 'sam' }, /sam is EMPLOYEE, and can't post/],
    ['an empty title', { title: '' }, /title is empty/],
    ['a padded title', { title: ' Sample' }, /title has spaces/],
    [
      'a title over the limit',
      { title: 'x'.repeat(MAX_ANNOUNCEMENT_TITLE_LENGTH + 1) },
      /title is over 120/,
    ],
    ['an empty body', { body: '' }, /body is empty/],
    ['a body over the limit', { body: 'x'.repeat(10_001) }, /body is over 10000/],
    ['a pinned draft', { published: undefined, pinned: { hoursAgo: 2 } }, /can't be pinned/],
    ['an edited draft', { published: undefined, edited: { hoursAgo: 2 } }, /can't be pinned/],
    ['a draft without `saved`', { published: undefined }, /needs `saved`/],
    ['a published post with `saved`', { saved: { hoursAgo: 2 } }, /only a draft has `saved`/],
    ['a pin before publishing', { pinned: { daysAgo: 2, at: [9, 0] } }, /pinned before/],
    ['an edit before publishing', { edited: { daysAgo: 1, at: [9, 0] } }, /edited before/],
    ['a creation after publishing', { created: { hoursAgo: 1 } }, /created after/],
  ])('rejects %s, naming the post', (_name, change, message) => {
    expect(() => posts(TODAY, [sample(change)])).toThrow(message);
    expect(() => posts(TODAY, [sample(change)])).toThrow(/Announcement "sample"/);
  });

  it('rejects a post by a former employee after they left', () => {
    // Rachel left 150 days before the seed date.
    const late = sample({ author: 'rachel', published: { daysAgo: 100, at: [9, 0] } });
    expect(() => posts(TODAY, [late])).toThrow(/"sample": rachel had left by then/);
    const early = sample({ author: 'rachel', published: { daysAgo: 160, at: [9, 0] } });
    expect(() => posts(TODAY, [early])).not.toThrow();
  });

  it('counts a title by characters, not code units', () => {
    // "😀" is two UTF-16 code units, and one character for Postgres's char_length.
    expect(() =>
      posts(TODAY, [sample({ title: '😀'.repeat(MAX_ANNOUNCEMENT_TITLE_LENGTH) })]),
    ).not.toThrow();
  });

  it('rejects a duplicate key', () => {
    expect(() => posts(TODAY, [sample(), sample()])).toThrow(/"sample": duplicate key/);
  });

  it(`rejects more than ${MAX_PINNED_ANNOUNCEMENTS} pinned posts`, () => {
    const pinned = (n: number) =>
      sample({ key: `pinned-${n}`, pinned: { daysAgo: 1, at: [10, 0] } });
    expect(() => posts(TODAY, [1, 2, 3].map(pinned))).not.toThrow();
    expect(() => posts(TODAY, [1, 2, 3, 4].map(pinned))).toThrow(/4 announcements are pinned/);
  });
});

describe('buildAnnouncementReadRows', () => {
  it('gives the demo users 3, 2 and 1 unread, one of them pinned for Sam', () => {
    expect(unreadFor('sam')).toEqual([...DEMO_UNREAD.sam].sort(byFeedOrder));
    expect(unreadFor('jordan')).toHaveLength(2);
    expect(unreadFor('priya')).toHaveLength(1);
    const pinned = new Set(posts().flatMap((r) => (r.pinnedAt ? [r.id] : [])));
    expect(unreadFor('sam').filter((key) => pinned.has(postId(key)))).toEqual(['holiday-schedule']);
  });

  it('keeps the demo counts on any day', () => {
    for (const today of [SUMMER, '2027-03-14', '2028-02-29']) {
      expect(
        [unreadFor('sam', today), unreadFor('jordan', today), unreadFor('priya', today)].map(
          (list) => list.length,
        ),
      ).toEqual([3, 2, 1]);
    }
  });

  it('never reads a draft, before publishing, or on or after the seed day', () => {
    const rows = posts();
    const published = new Map(rows.map((r) => [r.id, r.publishedAt]));
    const dayStart = atCompanyTime(TODAY, 0, 0);
    for (const read of reads()) {
      const at = published.get(read.announcementId);
      expect(at).toBeTruthy();
      expect(read.readAt! >= at!).toBe(true);
      expect(read.readAt! < dayStart).toBe(true);
    }
  });

  it('writes no rows for authors, who have read their own posts', () => {
    const authorOf = new Map(seedAnnouncements.map((p) => [postId(p.key), personId(p.author)]));
    for (const read of reads()) expect(read.employeeId).not.toBe(authorOf.get(read.announcementId));
  });

  it('has everyone who worked here then read every post older than 7 days', () => {
    const old = ['benefits-enrollment', 'all-hands-recap', 'security-training'];
    const readers = (key: string) => reads().filter((r) => r.announcementId === postId(key)).length;
    // Everyone still here but the author: the former employees left months before.
    for (const key of old) expect(readers(key)).toBe(active.length - 1);
  });

  it('has roughly half of the others read each recent post', () => {
    const demoAndAuthors = (author: string) => new Set([author, 'sam', 'jordan', 'priya']);
    for (const key of [
      'q1-planning',
      'expense-tool',
      'welcome-design-hires',
      'gateway-migration',
    ]) {
      const post = seedAnnouncements.find((p) => p.key === key)!;
      const others = seedEmployees.filter((e) => !demoAndAuthors(post.author).has(e.key));
      const read = reads().filter(
        (r) =>
          r.announcementId === postId(key) && others.some((e) => personId(e.key) === r.employeeId),
      ).length;
      expect(read / others.length).toBeGreaterThan(0.25);
      expect(read / others.length).toBeLessThan(0.75);
    }
  });

  it("doesn't read anything before someone's first day", () => {
    // Kai starts on 2026-12-01: posts from before then are read on or after that day...
    const kai = reads().filter((r) => r.employeeId === personId('kai'));
    for (const read of kai) {
      expect(read.readAt! >= atCompanyTime('2026-12-01', 9, 0)).toBe(true);
    }
    expect(kai.some((r) => r.announcementId === postId('security-training'))).toBe(true);
    // ...and seeding for a day before they start gives them no reads at all.
    expect(reads('2026-11-20').filter((r) => r.employeeId === personId('kai'))).toEqual([]);
  });

  it('gives former employees no reads from when they left', () => {
    const left = new Map(
      seedEmployees.flatMap((e) =>
        e.deactivatedDaysAgo === undefined ? [] : [[personId(e.key), deactivatedAtFor(e, TODAY)!]],
      ),
    );
    const formerReads = reads().filter((r) => left.has(r.employeeId));
    // Ian was there for Rachel's post, so former employees do have some reads.
    expect(formerReads.length).toBeGreaterThan(0);
    for (const read of formerReads) expect(read.readAt! < left.get(read.employeeId)!).toBe(true);
  });

  it('gives identical rows for the same day', () => {
    expect(reads()).toEqual(reads());
    const pairs = reads().map((r) => `${r.announcementId}:${r.employeeId}`);
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it.each<[string, Record<string, readonly string[]>, RegExp]>([
    ['an unknown demo user', { nobody: ['q1-planning'] }, /unknown employee "nobody"/],
    ['an unknown post', { sam: ['nothing'] }, /unknown announcement "nothing"/],
    ['a draft', { sam: ['offsite-draft'] }, /"offsite-draft" is a draft/],
    ["the demo user's own post", { jordan: ['gateway-migration'] }, /their own post/],
  ])('rejects demo unread lists naming %s', (_name, demoUnread, message) => {
    expect(() =>
      buildAnnouncementReadRows(seedAnnouncements, posts(), {
        today: TODAY,
        employees: seedEmployees,
        demoUnread,
      }),
    ).toThrow(message);
  });
});

/** The seed list's order, so expected unread lists compare regardless of how they're written. */
function byFeedOrder(a: string, b: string): number {
  const index = (key: string) => seedAnnouncements.findIndex((p) => p.key === key);
  return index(a) - index(b);
}
