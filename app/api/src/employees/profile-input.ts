// The rules for `updateMyProfile` input. Parsing trims text, turns empty text into `null` and
// tidies the skill list; each problem is reported against its field, so the edit form can show it
// under that field.
import { z } from 'zod';
import { MAX_SKILLS_PER_EMPLOYEE, skillNameError } from './skill-rules';

export const MAX_PREFERRED_NAME_LENGTH = 40;
export const MAX_PRONOUNS_LENGTH = 30;
export const MAX_PHONE_LENGTH = 30;
export const MIN_PHONE_DIGITS = 7;
export const MAX_BIO_LENGTH = 500;

/**
 * An optional text field: missing stays `undefined` (leave unchanged), `null` or blank becomes
 * `null` (clear it), anything else is trimmed and checked.
 *
 * @param label - The field's name in messages ("Bio").
 * @param max - The most characters after trimming.
 * @param check - Extra rules for the trimmed text; returns a message, or `null` if it's fine.
 */
function optionalText(label: string, max: number, check?: (text: string) => string | null) {
  return z
    .string()
    .nullish()
    .transform((value, ctx) => {
      if (value == null) return value;
      const text = value.trim();
      if (text === '') return null;
      const problem =
        text.length > max ? `${label} must be at most ${max} characters.` : check?.(text);
      if (problem) {
        ctx.addIssue({ code: 'custom', message: problem });
        return z.NEVER;
      }
      return text;
    });
}

/** Phone rules: only digits, spaces and `+ ( ) - .`, with at least {@link MIN_PHONE_DIGITS} digits. */
export function phoneProblem(phone: string): string | null {
  if (!/^[\d +().-]+$/.test(phone)) return 'Phone can only contain digits, spaces and + ( ) - .';
  if ((phone.match(/\d/g) ?? []).length < MIN_PHONE_DIGITS) {
    return `Phone must have at least ${MIN_PHONE_DIGITS} digits.`;
  }
  return null;
}

/**
 * The skill list: missing stays `undefined`; `null` clears it (`[]`). Otherwise at most
 * {@link MAX_SKILLS_PER_EMPLOYEE} entries (counted as sent), each trimmed and checked with
 * {@link skillNameError}; duplicates ignoring case are dropped, keeping the first spelling.
 */
const skillsSchema = z
  .array(z.string())
  .max(MAX_SKILLS_PER_EMPLOYEE, `Choose at most ${MAX_SKILLS_PER_EMPLOYEE} skills.`)
  .nullish()
  .transform((list, ctx) => {
    if (list === undefined) return undefined;
    const names: string[] = [];
    const seen = new Set<string>();
    for (const raw of list ?? []) {
      const name = raw.trim();
      const problem = skillNameError(name);
      if (problem) {
        ctx.addIssue({ code: 'custom', message: name ? `"${name}": ${problem}.` : `${problem}.` });
        return z.NEVER;
      }
      if (!seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        names.push(name);
      }
    }
    return names;
  });

/**
 * `UpdateMyProfileInput`, as sent by a client. Parse it with `parseInput`, which reports problems
 * as `fieldErrors` keyed by field name (`{ phone: "..." }`).
 */
export const profileInputSchema = z.object({
  preferredName: optionalText('Preferred name', MAX_PREFERRED_NAME_LENGTH),
  pronouns: optionalText('Pronouns', MAX_PRONOUNS_LENGTH),
  phone: optionalText('Phone', MAX_PHONE_LENGTH, phoneProblem),
  bio: optionalText('Bio', MAX_BIO_LENGTH),
  skills: skillsSchema,
});

/** A validated profile update. `undefined` leaves a field as it is; `null` clears it. */
export type ProfileUpdate = z.output<typeof profileInputSchema>;
