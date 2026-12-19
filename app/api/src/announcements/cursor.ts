// Keyset cursors for the announcement feed. A cursor is the sort key of the last post a client
// has: the next page is everything after it in (published_at, id) descending order. Clients treat
// cursors as opaque strings.
import { z } from 'zod';

/** Where a post sits in the feed's order. The ID breaks ties, so the order is total. */
export type FeedCursor = {
  /**
   * The exact `published_at`, as the database gives it from {@link PUBLISHED_AT_TEXT_FORMAT}:
   * UTC with all six fractional digits, e.g. `2026-12-13T03:00:00.123456Z`. A JavaScript `Date`
   * would round it to the millisecond, and the next page would then skip posts published earlier
   * in that same millisecond (by the database's clock, say).
   */
  publishedAt: string;
  id: string;
};

/**
 * The `to_char` format that writes a `timestamptz` (read `AT TIME ZONE 'UTC'`) the way
 * {@link FeedCursor.publishedAt} holds it. Postgres reads the result back with `::timestamptz`
 * exactly, microseconds included.
 */
export const PUBLISHED_AT_TEXT_FORMAT = 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"';

/** What {@link PUBLISHED_AT_TEXT_FORMAT} writes. */
const EXACT_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

/**
 * Whether `value` is an exact UTC time in the cursor's format, and a real one: `Date.parse` of its
 * millisecond part rejects impossible dates (Feb 30) that Postgres would refuse with an error.
 */
function isExactUtc(value: string): boolean {
  if (!EXACT_UTC.test(value)) return false;
  const milliseconds = `${value.slice(0, 23)}Z`;
  const parsed = Date.parse(milliseconds);
  return !Number.isNaN(parsed) && new Date(parsed).toISOString() === milliseconds;
}

/** The decoded JSON: `[publishedAt, id]`. */
const cursorJsonSchema = z.tuple([z.string().refine(isExactUtc), z.guid()]);

/** Encodes a post's sort key as `base64url(JSON.stringify([publishedAt, id]))`. */
export function encodeFeedCursor({ publishedAt, id }: FeedCursor): string {
  return Buffer.from(JSON.stringify([publishedAt, id])).toString('base64url');
}

/**
 * Reads a cursor made by {@link encodeFeedCursor}.
 *
 * @returns The sort key, or `null` if the string isn't a valid cursor (bad base64, bad JSON, the
 *   wrong shape, a time that isn't an exact, real UTC time in the cursor's format, or an ID that
 *   isn't a UUID), so the caller can report bad input.
 */
export function decodeFeedCursor(cursor: string): FeedCursor | null {
  // Node's base64url decoder skips characters it doesn't know, so check the alphabet first.
  if (!/^[A-Za-z0-9_-]+$/.test(cursor)) return null;
  try {
    const parsed = cursorJsonSchema.safeParse(
      JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')),
    );
    if (!parsed.success) return null;
    const [publishedAt, id] = parsed.data;
    return { publishedAt, id };
  } catch {
    return null; // Not JSON.
  }
}
