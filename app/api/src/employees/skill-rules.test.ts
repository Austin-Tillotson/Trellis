import { describe, expect, it } from 'vitest';
import { MAX_SKILL_NAME_LENGTH, skillNameError } from './skill-rules';

describe('skillNameError', () => {
  it('accepts a normal name, including one at the length limit', () => {
    expect(skillNameError('GraphQL')).toBeNull();
    expect(skillNameError('x'.repeat(MAX_SKILL_NAME_LENGTH))).toBeNull();
  });

  it.each(['', '   '])('rejects the blank name %j', (name) => {
    expect(skillNameError(name)).toBe('Skill name is empty');
  });

  it.each([' GraphQL', 'GraphQL ', '\tGraphQL'])('rejects the padded name %j', (name) => {
    expect(skillNameError(name)).toBe('Skill name has spaces at the start or end');
  });

  it('rejects a name over the length limit', () => {
    expect(skillNameError('x'.repeat(MAX_SKILL_NAME_LENGTH + 1))).toBe(
      'Skill name is longer than 40 characters',
    );
  });
});
