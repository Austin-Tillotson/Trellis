import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor } from './cursor';

const key = { lastName: "O'Connor", firstName: 'Liam', id: '3f2a1b4c-5d6e-5f70-8a9b-0c1d2e3f4a5b' };

describe('directory cursors', () => {
  it('round-trips the sort key, including accents and punctuation', () => {
    expect(decodeCursor(encodeCursor(key))).toEqual(key);
    const accented = { ...key, lastName: 'Romero', firstName: 'Lucía' };
    expect(decodeCursor(encodeCursor(accented))).toEqual(accented);
  });

  it('is base64url of the JSON array [lastName, firstName, id]', () => {
    const cursor = encodeCursor(key);
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(JSON.parse(Buffer.from(cursor, 'base64url').toString())).toEqual([
      key.lastName,
      key.firstName,
      key.id,
    ]);
  });

  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

  it.each([
    ['an empty string', ''],
    ['characters outside base64url', 'abc+/='],
    ['base64 that is not JSON', Buffer.from('not json').toString('base64url')],
    ['JSON of the wrong shape', encode({ lastName: 'Lee' })],
    ['too few parts', encode(['Lee', 'Marcus'])],
    ['an ID that is not a UUID', encode(['Lee', 'Marcus', 'not-a-uuid'])],
    ['a number instead of a name', encode([1, 'Marcus', key.id])],
  ])('rejects %s', (_label, cursor) => {
    expect(decodeCursor(cursor)).toBeNull();
  });
});
