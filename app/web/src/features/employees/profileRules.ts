// The rules for editing your own profile, as the web app checks them before saving. They mirror
// the API's (`app/api/src/employees/profile-input.ts`), messages included, so a problem shows
// under its field straight away; the API still checks everything, and its `fieldErrors` are shown
// the same way.

export const MAX_PREFERRED_NAME_LENGTH = 40;
export const MAX_PRONOUNS_LENGTH = 30;
export const MAX_PHONE_LENGTH = 30;
export const MIN_PHONE_DIGITS = 7;
export const MAX_BIO_LENGTH = 500;
export const MAX_SKILLS = 10;
export const MAX_SKILL_NAME_LENGTH = 40;

/** A problem with a phone number (already trimmed and not empty), or `null` if it's fine. */
export function phoneProblem(phone: string): string | null {
  if (phone.length > MAX_PHONE_LENGTH) {
    return `Phone must be at most ${MAX_PHONE_LENGTH} characters.`;
  }
  if (!/^[\d +().-]+$/.test(phone)) return 'Phone can only contain digits, spaces and + ( ) - .';
  if ((phone.match(/\d/g) ?? []).length < MIN_PHONE_DIGITS) {
    return `Phone must have at least ${MIN_PHONE_DIGITS} digits.`;
  }
  return null;
}

/** A problem with a longer-than-allowed text field, or `null`. Blank is always fine (clears it). */
export function lengthProblem(label: string, text: string, max: number): string | null {
  return text.trim().length > max ? `${label} must be at most ${max} characters.` : null;
}

/**
 * Why a skill can't be added to `skills`, or `null` if it can. `name` is already trimmed.
 * Duplicates are compared ignoring case, as the API does ("graphql" is "GraphQL").
 */
export function skillProblem(skills: readonly string[], name: string): string | null {
  if (name.length > MAX_SKILL_NAME_LENGTH) {
    return `Skill names can be at most ${MAX_SKILL_NAME_LENGTH} characters.`;
  }
  const existing = skills.find((skill) => skill.toLowerCase() === name.toLowerCase());
  if (existing) return `${existing} is already added.`;
  if (skills.length >= MAX_SKILLS) return `Choose at most ${MAX_SKILLS} skills.`;
  return null;
}

/** What {@link addSkills} did: the new list, and the first name it couldn't add, if any. */
export type AddSkillsResult = {
  skills: string[];
  /** Why adding stopped, and the names not added (that one first), to leave in the text box. */
  rejected: { problem: string; remaining: string[] } | null;
};

/**
 * Adds typed skill names to a list, in order: each is trimmed (blank ones skipped) and spelled
 * as a matching suggestion if there is one ("graphql" becomes "GraphQL"). Stops at the first
 * that {@link skillProblem} refuses.
 */
export function addSkills(
  skills: readonly string[],
  names: readonly string[],
  suggestions: readonly string[] = [],
): AddSkillsResult {
  const next = [...skills];
  for (const [index, raw] of names.entries()) {
    const typed = raw.trim();
    if (!typed) continue;
    const lower = typed.toLowerCase();
    const name = suggestions.find((suggestion) => suggestion.toLowerCase() === lower) ?? typed;
    const problem = skillProblem(next, name);
    if (problem) {
      const remaining = names
        .slice(index)
        .map((rest) => rest.trim())
        .filter(Boolean);
      return { skills: next, rejected: { problem, remaining } };
    }
    next.push(name);
  }
  return { skills: next, rejected: null };
}
