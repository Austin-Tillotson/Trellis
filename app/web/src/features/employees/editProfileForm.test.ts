import { CombinedGraphQLErrors } from '@apollo/client';
import { describe, expect, it } from 'vitest';
import {
  editProfileReducer,
  firstErrorField,
  initEditProfile,
  isDirty,
  saveErrorsFrom,
  toInput,
  validate,
  type EditProfileState,
  type ProfileValues,
} from './editProfileForm';

const VALUES: ProfileValues = {
  preferredName: '',
  pronouns: 'he/him',
  phone: '(555) 014-7781',
  bio: 'Frontend focused.',
  skills: ['React', 'CSS'],
};

function edited(changes: Partial<ProfileValues>): EditProfileState {
  return { ...initEditProfile(VALUES), values: { ...VALUES, ...changes } };
}

describe('editProfileReducer', () => {
  it('edits a field and clears only that field’s problem', () => {
    const failed = editProfileReducer(initEditProfile(VALUES), {
      type: 'fail',
      errors: { phone: 'Bad phone', bio: 'Too long' },
    });
    const next = editProfileReducer(failed, { type: 'edit', field: 'phone', value: '555' });
    expect(next.values.phone).toBe('555');
    expect(next.errors).toEqual({ bio: 'Too long' });
    expect(next.initial).toBe(failed.initial);
  });

  it('sets the skills and clears their problem', () => {
    const failed = editProfileReducer(initEditProfile(VALUES), {
      type: 'fail',
      errors: { skills: 'Too many' },
    });
    const next = editProfileReducer(failed, { type: 'setSkills', skills: ['Go'] });
    expect(next.values.skills).toEqual(['Go']);
    expect(next.errors).toEqual({});
  });

  it('records problems and the banner, and starts over on reset', () => {
    const failed = editProfileReducer(initEditProfile(VALUES), {
      type: 'fail',
      errors: {},
      formError: 'Offline',
    });
    expect(failed.formError).toBe('Offline');
    const values = { ...VALUES, bio: 'New' };
    expect(editProfileReducer(failed, { type: 'reset', values })).toEqual(initEditProfile(values));
  });
});

describe('isDirty', () => {
  it('is false until something changes, ignoring spaces at the ends', () => {
    expect(isDirty(initEditProfile(VALUES))).toBe(false);
    expect(isDirty(edited({ pronouns: ' he/him ' }))).toBe(false);
    expect(isDirty(edited({ preferredName: 'Sammy' }))).toBe(true);
  });

  it('notices added, removed and reordered skills', () => {
    expect(isDirty(edited({ skills: ['React', 'CSS', 'Go'] }))).toBe(true);
    expect(isDirty(edited({ skills: ['React'] }))).toBe(true);
    expect(isDirty(edited({ skills: ['CSS', 'React'] }))).toBe(true);
  });

  it('is false again once a change is undone', () => {
    expect(isDirty(edited({ bio: 'Frontend focused.', skills: ['React', 'CSS'] }))).toBe(false);
  });
});

describe('toInput', () => {
  it('sends only what changed, trimmed, with blank as null', () => {
    expect(toInput(edited({ preferredName: '  Sammy ', bio: '   ' }))).toEqual({
      preferredName: 'Sammy',
      bio: null,
    });
    expect(toInput(edited({ skills: ['React'] }))).toEqual({ skills: ['React'] });
    expect(toInput(initEditProfile(VALUES))).toEqual({});
  });
});

describe('validate', () => {
  it('passes the current values and blanks', () => {
    expect(validate(VALUES)).toEqual({});
    expect(validate({ ...VALUES, phone: '  ', bio: '' })).toEqual({});
  });

  it('checks phone numbers as the API does', () => {
    expect(validate({ ...VALUES, phone: '555-12' }).phone).toBe(
      'Phone must have at least 7 digits.',
    );
    expect(validate({ ...VALUES, phone: '555 014 7781 ext 2' }).phone).toBe(
      'Phone can only contain digits, spaces and + ( ) - .',
    );
    expect(validate({ ...VALUES, phone: ' +44 20 7946 0958 ' }).phone).toBeUndefined();
  });

  it('checks lengths after trimming', () => {
    expect(validate({ ...VALUES, preferredName: 'x'.repeat(41) }).preferredName).toBe(
      'Preferred name must be at most 40 characters.',
    );
    expect(validate({ ...VALUES, pronouns: ` ${'x'.repeat(30)} ` }).pronouns).toBeUndefined();
    expect(validate({ ...VALUES, bio: 'x'.repeat(501) }).bio).toBe(
      'Bio must be at most 500 characters.',
    );
  });

  it('finds the first problem in form order', () => {
    expect(firstErrorField({ bio: 'x', phone: 'y' })).toBe('phone');
    expect(firstErrorField({})).toBeUndefined();
  });
});

describe('saveErrorsFrom', () => {
  it('puts the API’s fieldErrors under their fields', () => {
    const error = new CombinedGraphQLErrors({
      errors: [
        {
          message: 'Phone must have at least 7 digits.',
          extensions: {
            code: 'BAD_USER_INPUT',
            fieldErrors: { phone: 'Phone must have at least 7 digits.', 'skills.3': 'Too long.' },
          },
        },
      ],
    });
    expect(saveErrorsFrom(error)).toEqual({
      errors: { phone: 'Phone must have at least 7 digits.', skills: 'Too long.' },
      formError: null,
    });
  });

  it('shows a bad-input error without known fields as the banner', () => {
    const error = new CombinedGraphQLErrors({
      errors: [{ message: 'Invalid input.', extensions: { code: 'BAD_USER_INPUT' } }],
    });
    expect(saveErrorsFrom(error)).toEqual({ errors: {}, formError: 'Invalid input.' });
  });

  it('shows anything else as a general banner', () => {
    const expected = {
      errors: {},
      formError: "Couldn't save your profile. Check your connection and try again.",
    };
    expect(saveErrorsFrom(new Error('Failed to fetch'))).toEqual(expected);
    const internal = new CombinedGraphQLErrors({
      errors: [{ message: 'Boom', extensions: { code: 'INTERNAL_SERVER_ERROR' } }],
    });
    expect(saveErrorsFrom(internal)).toEqual(expected);
  });
});
