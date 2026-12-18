import { describe, expect, it } from 'vitest';
import { decodeFeedCursor, encodeFeedCursor } from './cursor';

const key = {
  publishedAt: '2026-12-13T03:00:00.123456Z',
  id: '3f2a1b4c-5d6e-5f70-8a9b-0c1d2e3f4a5b',
};

describe('feed cursors', () => {
  it('round-trips the sort key, to the microsecond', () => {
    expect(decodeFeedCursor(encodeFeedCursor(key))).toEqual(key);
  });

  it('is base64url of the JSON array [publishedAt, id]', () => {
    const cursor = encodeFeedCursor(key);
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(JSON.parse(Buffer.from(cursor, 'base64url').toString())).toEqual([
      key.publishedAt,
      key.id,
    ]);
  });

  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

  it.each([
    ['an empty string', ''],
    ['characters outside base64url', 'abc+/='],
    ['base64 that is not JSON', Buffer.from('not json').toString('base64url')],
    ['JSON of the wrong shape', encode({ publishedAt: key.publishedAt })],
    ['too few parts', encode([key.publishedAt])],
    ['a time that is not ISO 8601', encode(['Dec 13 2026', key.id])],
    ['a time to the millisecond only', encode(['2026-12-13T03:00:00.123Z', key.id])],
    ['a time with an offset instead of Z', encode(['2026-12-12T20:00:00.123456-07:00', key.id])],
    ['an impossible date', encode(['2026-02-30T03:00:00.000000Z', key.id])],
    ['an impossible time', encode(['2026-12-13T25:00:00.000000Z', key.id])],
    ['a number for the time', encode([1797130800000, key.id])],
    ['an ID that is not a UUID', encode([key.publishedAt, 'not-a-uuid'])],
    ['a directory cursor', encode(['Lee', 'Marcus', key.id])],
  ])('rejects %s', (_label, cursor) => {
    expect(decodeFeedCursor(cursor)).toBeNull();
  });
});
