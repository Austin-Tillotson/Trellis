// Keyset cursors for the employee directory. A cursor is the sort key of the last row a client
// has: the next page is everything after it in (last_name, first_name, id) order. Clients treat
// cursors as opaque strings.
import { z } from 'zod';

/** Where a row sits in the directory's sort order. The ID breaks ties, so the order is total. */
export type DirectoryCursor = {
  lastName: string;
  firstName: string;
  id: string;
};

/** The decoded JSON: `[lastName, firstName, id]`. */
const cursorJsonSchema = z.tuple([z.string(), z.string(), z.guid()]);

/** Encodes a row's sort key as `base64url(JSON.stringify([lastName, firstName, id]))`. */
export function encodeCursor({ lastName, firstName, id }: DirectoryCursor): string {
  return Buffer.from(JSON.stringify([lastName, firstName, id])).toString('base64url');
}

/**
 * Reads a cursor made by {@link encodeCursor}.
 *
 * @returns The sort key, or `null` if the string isn't a valid cursor (bad base64, bad JSON, the
 *   wrong shape or an ID that isn't a UUID), so the caller can report bad input.
 */
export function decodeCursor(cursor: string): DirectoryCursor | null {
  // Node's base64url decoder skips characters it doesn't know, so check the alphabet first.
  if (!/^[A-Za-z0-9_-]+$/.test(cursor)) return null;
  try {
    const parsed = cursorJsonSchema.safeParse(
      JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')),
    );
    if (!parsed.success) return null;
    const [lastName, firstName, id] = parsed.data;
    return { lastName, firstName, id };
  } catch {
    return null; // Not JSON.
  }
}
