import { describe, expect, it } from 'vitest';
import { addSkills, MAX_SKILLS, skillProblem } from './profileRules';

describe('addSkills', () => {
  it('adds trimmed names in order, skipping blanks', () => {
    expect(addSkills(['React'], [' Go ', '', 'Rust'])).toEqual({
      skills: ['React', 'Go', 'Rust'],
      rejected: null,
    });
  });

  it('spells a name like the matching suggestion', () => {
    expect(addSkills([], ['graphql'], ['GraphQL', 'Go']).skills).toEqual(['GraphQL']);
  });

  it('refuses a duplicate, ignoring case, and keeps what is left', () => {
    expect(addSkills(['CSS'], ['Go', 'css', 'Rust'])).toEqual({
      skills: ['CSS', 'Go'],
      rejected: { problem: 'CSS is already added.', remaining: ['css', 'Rust'] },
    });
  });

  it(`stops at ${MAX_SKILLS} skills`, () => {
    const full = Array.from({ length: MAX_SKILLS }, (_, i) => `Skill ${i}`);
    expect(addSkills(full, ['One more']).rejected?.problem).toBe('Choose at most 10 skills.');
    expect(addSkills(full.slice(1), ['A', 'B'])).toEqual({
      skills: [...full.slice(1), 'A'],
      rejected: { problem: 'Choose at most 10 skills.', remaining: ['B'] },
    });
  });

  it('refuses names over 40 characters', () => {
    expect(skillProblem([], 'x'.repeat(41))).toBe('Skill names can be at most 40 characters.');
    expect(skillProblem([], 'x'.repeat(40))).toBeNull();
  });
});
