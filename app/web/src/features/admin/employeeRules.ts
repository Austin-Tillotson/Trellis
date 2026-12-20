// The rules for an employee record, as the editor checks them before saving. They mirror the
// API's (`app/api/src/admin/employee-input.ts`), messages included, so a problem shows under its
// field straight away; the API still checks everything, including the org rules (who may manage
// whom), and its `fieldErrors` are shown the same way.
import { addDays, formatDateRange } from '../../lib/dates';
import { MAX_PHONE_LENGTH, phoneProblem } from '../employees/profileRules';

export {
  MAX_PHONE_LENGTH,
  MAX_PREFERRED_NAME_LENGTH,
  MAX_PRONOUNS_LENGTH,
} from '../employees/profileRules';

export const MAX_NAME_LENGTH = 40;
export const MAX_JOB_TITLE_LENGTH = 80;
export const MAX_LOCATION_LENGTH = 60;
export const MAX_EMAIL_LENGTH = 254;
export const EARLIEST_HIRE_DATE = '1990-01-01';
export const HIRE_DATE_DAYS_AHEAD = 90;

export const CHOOSE_DEPARTMENT = 'Choose a department.';
export const CHOOSE_MANAGER = 'Choose a manager.';
export const DEMO_LOCKED = 'Demo accounts keep their role and email.';
export const OWN_ROLE = "You can't change your own role.";

/** The number of characters, counting each emoji or accented letter once, as the API does. */
function length(text: string): number {
  return [...text].length;
}

/** A required field's problem: missing, or longer than `max`. `label` reads "a first name". */
export function requiredTextProblem(label: string, text: string, max: number): string | null {
  const trimmed = text.trim();
  if (trimmed === '') return `Add ${label}.`;
  if (length(trimmed) > max) {
    return `Keep the ${label.replace(/^an? /, '')} to ${max} characters or fewer.`;
  }
  return null;
}

/** An optional field's problem: longer than `max`. Blank is fine (it clears the field). */
export function optionalTextProblem(label: string, text: string, max: number): string | null {
  return length(text.trim()) > max ? `Keep the ${label} to ${max} characters or fewer.` : null;
}

/**
 * What the API accepts as an email address: zod 4's default `z.email()` pattern, copied from
 * `zod/v4/core/regexes.js` (`email`, zod 4.6.7) so the web app needn't depend on zod. Only the
 * `\-` escapes are dropped (lint), which matches the same: a `-` last in a class is literal. Keep
 * it in step if the API's zod changes it.
 */
const EMAIL_PATTERN =
  /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

/**
 * The work email's problem: missing, or not an address. Like the API, it checks the address
 * trimmed and lowercased, against the same pattern and length.
 */
export function emailProblem(email: string): string | null {
  const address = email.trim().toLowerCase();
  if (address === '') return 'Add a work email.';
  if (address.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(address)) {
    return 'Enter a valid email address.';
  }
  return null;
}

/** The latest hire date allowed: 90 days after today, so future starters can be added. */
export function latestHireDate(today: string): string {
  return addDays(today, HIRE_DATE_DAYS_AHEAD);
}

/** The hire date's problem: missing, or outside 1990 to 90 days from today. */
export function hireDateProblem(hireDate: string, today: string): string | null {
  if (hireDate === '') return 'Pick a hire date.';
  if (hireDate < EARLIEST_HIRE_DATE) {
    return `Pick a hire date on or after ${formatDateRange(EARLIEST_HIRE_DATE, EARLIEST_HIRE_DATE, today)}.`;
  }
  const latest = latestHireDate(today);
  if (hireDate > latest) {
    return `Pick a hire date on or before ${formatDateRange(latest, latest, today)}.`;
  }
  return null;
}

/** The phone's problem, if one was given: its length first, then the profile's phone rules. */
export function employeePhoneProblem(phone: string): string | null {
  const trimmed = phone.trim();
  if (trimmed === '') return null;
  return optionalTextProblem('phone', trimmed, MAX_PHONE_LENGTH) ?? phoneProblem(trimmed);
}
