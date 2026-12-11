import { describe, expect, it } from 'vitest';
import { parseInput } from '../graphql/errors';
import { profileInputSchema } from './profile-input';

const parse = (input: Record<string, unknown>) => profileInputSchema.parse(input);

/** The `fieldErrors` a resolver would send for this input. */
function fieldErrors(input: Record<string, unknown>): Record<string, string> {
  try {
    parseInput(profileInputSchema, input);
  } catch (error) {
    return (error as { extensions: { fieldErrors: Record<string, string> } }).extensions
      .fieldErrors;
  }
  throw new Error('expected the input to be rejected');
}

describe('profile input: missing, null and blank', () => {
  it('leaves out fields that were not sent', () => {
    expect(parse({})).toEqual({});
    expect(parse({ bio: 'Hi.' })).toEqual({ bio: 'Hi.' });
  });

  it('clears a field sent as null or blank text', () => {
    expect(parse({ preferredName: null, pronouns: '', phone: '   ', bio: '\n' })).toEqual({
      preferredName: null,
      pronouns: null,
      phone: null,
      bio: null,
    });
  });

  it('trims text', () => {
    expect(parse({ preferredName: '  Sammy ', bio: ' Frontend. ' })).toEqual({
      preferredName: 'Sammy',
      bio: 'Frontend.',
    });
  });
});

describe('profile input: length limits (after trimming)', () => {
  it.each([
    ['preferredName', 40, 'Preferred name must be at most 40 characters.'],
    ['pronouns', 30, 'Pronouns must be at most 30 characters.'],
    ['bio', 500, 'Bio must be at most 500 characters.'],
  ])('%s allows %i characters, not one more', (field, max, message) => {
    expect(parse({ [field]: ` ${'a'.repeat(max)} ` })).toEqual({ [field]: 'a'.repeat(max) });
    expect(fieldErrors({ [field]: 'a'.repeat(max + 1) })).toEqual({ [field]: message });
  });
});

describe('profile input: phone', () => {
  it.each(['(555) 014-7781', '+1 555 014 7781', '555.014.7781', '5550147'])(
    'accepts %j',
    (phone) => {
      expect(parse({ phone })).toEqual({ phone });
    },
  );

  it.each([
    ['555-CALL-NOW', 'Phone can only contain digits, spaces and + ( ) - .'],
    ['ext. 12', 'Phone can only contain digits, spaces and + ( ) - .'],
    ['555-01', 'Phone must have at least 7 digits.'],
    ['1'.repeat(31), 'Phone must be at most 30 characters.'],
  ])('rejects %j', (phone, message) => {
    expect(fieldErrors({ phone })).toEqual({ phone: message });
  });
});

describe('profile input: skills', () => {
  it('trims, keeps the order, and drops repeats ignoring case (keeping the first)', () => {
    expect(parse({ skills: [' GraphQL', 'React ', 'graphql', 'REACT', 'Go'] })).toEqual({
      skills: ['GraphQL', 'React', 'Go'],
    });
  });

  it('clears the list when sent null or []', () => {
    expect(parse({ skills: null })).toEqual({ skills: [] });
    expect(parse({ skills: [] })).toEqual({ skills: [] });
  });

  it('allows 10 skills but not 11', () => {
    const names = Array.from({ length: 11 }, (_, i) => `Skill ${i}`);
    expect(parse({ skills: names.slice(0, 10) }).skills).toHaveLength(10);
    expect(fieldErrors({ skills: names })).toEqual({ skills: 'Choose at most 10 skills.' });
  });

  it('rejects a blank skill or one over 40 characters, under "skills"', () => {
    expect(fieldErrors({ skills: ['React', '  '] })).toEqual({ skills: 'Skill name is empty.' });
    const long = 'x'.repeat(41);
    expect(fieldErrors({ skills: [long] })).toEqual({
      skills: `"${long}": Skill name is longer than 40 characters.`,
    });
  });
});

describe('profile input: errors', () => {
  it('reports every bad field at once, as BAD_USER_INPUT', () => {
    let thrown: unknown;
    try {
      parseInput(profileInputSchema, { phone: 'abc', bio: 'a'.repeat(501), pronouns: 'they/them' });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({
      message: 'Phone can only contain digits, spaces and + ( ) - .',
      extensions: {
        code: 'BAD_USER_INPUT',
        fieldErrors: {
          phone: 'Phone can only contain digits, spaces and + ( ) - .',
          bio: 'Bio must be at most 500 characters.',
        },
      },
    });
  });
});
