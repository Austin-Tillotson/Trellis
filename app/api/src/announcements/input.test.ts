import { describe, expect, it } from 'vitest';
import {
  announcementInputSchema,
  BODY_REQUIRED,
  BODY_TOO_LONG,
  createAnnouncementSchema,
  DRAFT_CANT_BE_PINNED,
  TITLE_REQUIRED,
  TITLE_TOO_LONG,
} from './input';

/** The problems a parse reports, by field. */
function problems(result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) {
  return Object.fromEntries(
    (result.error?.issues ?? []).map((issue) => [issue.path.join('.'), issue.message]),
  );
}

describe('announcementInputSchema', () => {
  it('trims the title and the ends of the body, keeping the Markdown inside', () => {
    expect(
      announcementInputSchema.parse({ title: '  Hello  ', body: '\n  # Head\n\n- one\n  ' }),
    ).toEqual({ title: 'Hello', body: '# Head\n\n- one' });
  });

  it('accepts a title of 120 and a body of 10,000 characters, counted as characters', () => {
    expect(
      announcementInputSchema.safeParse({ title: '😀'.repeat(120), body: 'é'.repeat(10_000) })
        .success,
    ).toBe(true);
  });

  it.each([
    ['an empty title', { title: '', body: 'x' }, { title: TITLE_REQUIRED }],
    ['a title of spaces', { title: '   ', body: 'x' }, { title: TITLE_REQUIRED }],
    ['a 121-character title', { title: 'x'.repeat(121), body: 'x' }, { title: TITLE_TOO_LONG }],
    ['an empty body', { title: 'x', body: ' \n ' }, { body: BODY_REQUIRED }],
    ['a 10,001-character body', { title: 'x', body: 'x'.repeat(10_001) }, { body: BODY_TOO_LONG }],
    ['both at once', { title: '', body: '' }, { title: TITLE_REQUIRED, body: BODY_REQUIRED }],
  ])('reports %s against its field', (_name, input, expected) => {
    expect(problems(announcementInputSchema.safeParse(input))).toEqual(expected);
  });

  it('counts the limit after trimming', () => {
    expect(
      announcementInputSchema.safeParse({ title: ` ${'x'.repeat(120)} `, body: 'x' }).success,
    ).toBe(true);
  });

  it('uses the design’s messages', () => {
    expect([TITLE_REQUIRED, TITLE_TOO_LONG, BODY_REQUIRED, BODY_TOO_LONG]).toEqual([
      'Add a title.',
      'Keep the title to 120 characters or fewer.',
      'Write something.',
      'Keep the post to 10,000 characters or fewer.',
    ]);
  });
});

describe('createAnnouncementSchema', () => {
  const valid = { title: 'Hi', body: 'Body' };

  it('defaults pinned to false', () => {
    expect(createAnnouncementSchema.parse({ ...valid, publish: false })).toEqual({
      ...valid,
      publish: false,
      pinned: false,
    });
    expect(createAnnouncementSchema.parse({ ...valid, publish: true, pinned: null }).pinned).toBe(
      false,
    );
  });

  it('allows pinning only when publishing', () => {
    expect(
      createAnnouncementSchema.safeParse({ ...valid, publish: true, pinned: true }).success,
    ).toBe(true);
    expect(
      problems(createAnnouncementSchema.safeParse({ ...valid, publish: false, pinned: true })),
    ).toEqual({ pinned: DRAFT_CANT_BE_PINNED });
  });

  it('reports a pinned draft along with the text problems', () => {
    expect(
      problems(
        createAnnouncementSchema.safeParse({ title: '', body: 'x', publish: false, pinned: true }),
      ),
    ).toEqual({ title: TITLE_REQUIRED, pinned: DRAFT_CANT_BE_PINNED });
  });
});
