import { CombinedGraphQLErrors } from '@apollo/client';
import { describe, expect, it } from 'vitest';
import {
  BODY_REQUIRED,
  BODY_TOO_LONG,
  composeFormReducer,
  DRAFT_CANT_BE_PINNED,
  EMPTY_VALUES,
  firstErrorField,
  initComposeForm,
  isDirty,
  saveErrorsFrom,
  TITLE_REQUIRED,
  TITLE_TOO_LONG,
  toInput,
  validate,
} from './composeForm';

const graphQLError = (message: string, extensions: Record<string, unknown>) =>
  new CombinedGraphQLErrors({ errors: [{ message, extensions }] });

describe('the messages', () => {
  it('match the API word for word', () => {
    expect([
      TITLE_REQUIRED,
      TITLE_TOO_LONG,
      BODY_REQUIRED,
      BODY_TOO_LONG,
      DRAFT_CANT_BE_PINNED,
    ]).toEqual([
      'Add a title.',
      'Keep the title to 120 characters or fewer.',
      'Write something.',
      'Keep the post to 10,000 characters or fewer.',
      "Drafts can't be pinned. Publish it to pin it.",
    ]);
  });
});

describe('validate', () => {
  it('accepts a title and a body', () => {
    expect(validate({ title: 'Hi', body: 'There', pinned: false })).toEqual({});
  });

  it.each([
    ['empty', { title: '', body: '' }, { title: TITLE_REQUIRED, body: BODY_REQUIRED }],
    ['only spaces', { title: '   ', body: ' \n ' }, { title: TITLE_REQUIRED, body: BODY_REQUIRED }],
    ['a 121-character title', { title: 'x'.repeat(121), body: 'x' }, { title: TITLE_TOO_LONG }],
    ['a 10,001-character body', { title: 'x', body: 'x'.repeat(10_001) }, { body: BODY_TOO_LONG }],
  ])('reports %s', (_name, values, expected) => {
    expect(validate({ ...values, pinned: false })).toEqual(expected);
  });

  it('counts after trimming, and an emoji as one character, as the API does', () => {
    expect(validate({ title: ` ${'x'.repeat(120)} `, body: 'x', pinned: false })).toEqual({});
    expect(validate({ title: '😀'.repeat(120), body: 'x', pinned: false })).toEqual({});
    expect(validate({ title: '😀'.repeat(121), body: 'x', pinned: false })).toEqual({
      title: TITLE_TOO_LONG,
    });
  });
});

describe('composeFormReducer', () => {
  const start = initComposeForm({ title: 'Draft', body: 'Text', pinned: false });

  it('tracks whether anything changed since it started', () => {
    expect(isDirty(start)).toBe(false);
    const typed = composeFormReducer(start, { type: 'setTitle', value: 'Draft 2' });
    expect(isDirty(typed)).toBe(true);
    expect(isDirty(composeFormReducer(typed, { type: 'setTitle', value: 'Draft' }))).toBe(false);
    expect(isDirty(composeFormReducer(start, { type: 'setPinned', value: true }))).toBe(true);
  });

  it("clears an edited field's problem and the banner, keeping the others", () => {
    const failed = composeFormReducer(start, {
      type: 'fail',
      errors: { title: TITLE_REQUIRED, body: BODY_REQUIRED },
      formError: 'Pinned is full',
    });
    const fixing = composeFormReducer(failed, { type: 'setBody', value: 'Now' });
    expect(fixing.errors).toEqual({ title: TITLE_REQUIRED });
    expect(fixing.formError).toBeNull();
  });

  it('starts again on reset', () => {
    const typed = composeFormReducer(start, { type: 'setBody', value: 'Changed' });
    expect(composeFormReducer(typed, { type: 'reset', values: EMPTY_VALUES })).toEqual(
      initComposeForm(EMPTY_VALUES),
    );
  });
});

describe('firstErrorField', () => {
  it('is the first field on screen with a problem', () => {
    expect(firstErrorField({ pinned: 'x', body: 'y' })).toBe('body');
    expect(firstErrorField({})).toBeUndefined();
  });
});

describe('toInput', () => {
  it('sends the title and body as typed (the API trims)', () => {
    expect(toInput({ title: ' Hi ', body: 'x', pinned: true })).toEqual({
      title: ' Hi ',
      body: 'x',
    });
  });
});

describe('saveErrorsFrom', () => {
  it('puts fieldErrors under their fields', () => {
    expect(
      saveErrorsFrom(
        graphQLError('Add a title.', {
          code: 'BAD_USER_INPUT',
          fieldErrors: { title: TITLE_REQUIRED, pinned: DRAFT_CANT_BE_PINNED },
        }),
      ),
    ).toEqual({ errors: { title: TITLE_REQUIRED, pinned: DRAFT_CANT_BE_PINNED }, formError: null });
  });

  it.each(['CONFLICT', 'FORBIDDEN', 'NOT_FOUND'])("shows %s's message as a banner", (code) => {
    expect(saveErrorsFrom(graphQLError('Three posts are already pinned.', { code }))).toEqual({
      errors: {},
      formError: 'Three posts are already pinned.',
    });
  });

  it('falls back to a general banner', () => {
    expect(saveErrorsFrom(new Error('offline')).formError).toBe(
      "Couldn't save the post. Check your connection and try again.",
    );
  });
});
