// The rules for skills, in one place: used by the seed builders now and by `updateMyProfile`'s
// input schema (2.1.5), so the demo data and what a user can save never drift apart.
// The database backs up the blank and padded rules with `skills_name_trimmed_check`.

/** The most skills one employee may have. */
export const MAX_SKILLS_PER_EMPLOYEE = 10;

/** The longest skill name, in characters. */
export const MAX_SKILL_NAME_LENGTH = 40;

/**
 * Checks one skill name as it would be stored.
 *
 * Doesn't trim: callers that take user input trim first, so a padded name here is a bug in the
 * data, not something to fix quietly.
 *
 * @returns Why the name can't be stored, or `null` if it's fine.
 */
export function skillNameError(name: string): string | null {
  if (name.trim() === '') return 'Skill name is empty';
  if (name !== name.trim()) return 'Skill name has spaces at the start or end';
  if (name.length > MAX_SKILL_NAME_LENGTH) {
    return `Skill name is longer than ${MAX_SKILL_NAME_LENGTH} characters`;
  }
  return null;
}
