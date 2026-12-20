// The rules for `EmployeeInput`, shared by createEmployee and updateEmployee. Parsing trims text,
// lowercases the email and turns blank optional text into `null`; each problem is reported
// against its field, so the editor can show it there. Only the input's own rules live here; the
// org rules (who may manage whom, demo accounts, roles) are in org-rules.ts and employee-writes.ts.
import { z } from 'zod';
import {
  MAX_PHONE_LENGTH,
  MAX_PREFERRED_NAME_LENGTH,
  MAX_PRONOUNS_LENGTH,
  phoneProblem,
} from '../employees/profile-input';
import { formatRuleDate } from '../time-off/request-input';
import { addDays } from '../time-off/company-date';

export const MAX_NAME_LENGTH = 40;
export const MAX_JOB_TITLE_LENGTH = 80;
export const MAX_LOCATION_LENGTH = 60;
/** The longest address SMTP allows. */
export const MAX_EMAIL_LENGTH = 254;
export const EARLIEST_HIRE_DATE = '1990-01-01';
/** How far ahead a hire date may be: future starters appear in the directory from now. */
export const HIRE_DATE_DAYS_AHEAD = 90;

/** A required text field: trimmed, 1 to `max` characters (counted by character). */
function requiredText(label: string, max: number, missing = `Add ${label}.`) {
  return z.string().transform((value, ctx) => {
    const text = value.trim();
    const problem =
      text === ''
        ? missing
        : [...text].length > max
          ? `Keep the ${label.replace(/^an? /, '')} to ${max} characters or fewer.`
          : null;
    if (problem) {
      ctx.addIssue({ code: 'custom', message: problem });
      return z.NEVER;
    }
    return text;
  });
}

/** An optional text field: missing, `null` or blank becomes `null`; otherwise trimmed and checked. */
function optionalText(label: string, max: number, check?: (text: string) => string | null) {
  return z
    .string()
    .nullish()
    .transform((value, ctx) => {
      const text = value?.trim() ?? '';
      if (text === '') return null;
      const problem =
        [...text].length > max ? `Keep the ${label} to ${max} characters or fewer.` : check?.(text);
      if (problem) {
        ctx.addIssue({ code: 'custom', message: problem });
        return z.NEVER;
      }
      return text;
    });
}

/** The address, trimmed and lowercased; the unique index then compares like with like. */
const emailSchema = z.string().transform((value, ctx) => {
  const email = value.trim().toLowerCase();
  const problem =
    email === ''
      ? 'Add a work email.'
      : email.length > MAX_EMAIL_LENGTH || !z.email().safeParse(email).success
        ? 'Enter a valid email address.'
        : null;
  if (problem) {
    ctx.addIssue({ code: 'custom', message: problem });
    return z.NEVER;
  }
  return email;
});

/**
 * `EmployeeInput`'s schema for a company date `today` (the hire date's latest day moves with it).
 * The `Date` scalar has already checked `hireDate` is a real date, and the `Role` enum the role.
 */
export function employeeInputSchema(today: string) {
  const latestHire = addDays(today, HIRE_DATE_DAYS_AHEAD);
  return z.object({
    firstName: requiredText('a first name', MAX_NAME_LENGTH),
    lastName: requiredText('a last name', MAX_NAME_LENGTH),
    preferredName: optionalText('preferred name', MAX_PREFERRED_NAME_LENGTH),
    pronouns: optionalText('pronouns', MAX_PRONOUNS_LENGTH),
    email: emailSchema,
    jobTitle: requiredText('a job title', MAX_JOB_TITLE_LENGTH),
    role: z.enum(['EMPLOYEE', 'MANAGER', 'ADMIN']),
    departmentId: z.guid('Choose a department.'),
    // Whether the person needs one is an org rule; here it only has to look like an ID.
    managerId: z
      .guid("Choose an active manager outside this person's team.")
      .nullish()
      .transform((value) => value ?? null),
    location: requiredText('a location', MAX_LOCATION_LENGTH),
    hireDate: z.string().transform((value, ctx) => {
      const problem =
        value < EARLIEST_HIRE_DATE
          ? `Pick a hire date on or after ${formatRuleDate(EARLIEST_HIRE_DATE, today)}.`
          : value > latestHire
            ? `Pick a hire date on or before ${formatRuleDate(latestHire, today)}.`
            : null;
      if (problem) {
        ctx.addIssue({ code: 'custom', message: problem });
        return z.NEVER;
      }
      return value;
    }),
    phone: optionalText('phone', MAX_PHONE_LENGTH, phoneProblem),
  });
}

/** A validated `EmployeeInput`: tidied, every field present, `null` for empty optional ones. */
export type EmployeeInput = z.output<ReturnType<typeof employeeInputSchema>>;
