// The rules for a new time off request, in one place: the preview reports them as problems and
// `requestTimeOff` throws them as BAD_USER_INPUT, so the two can never disagree. Pure functions;
// `requests.ts` gathers the facts they need (cost, overlaps, balance) from the database.
import { z } from 'zod';
import type { FieldErrors } from '../graphql/errors';
import { addDays, daysBetween, isoDate, yearOf } from './company-date';

/** The longest request, in calendar days, counting both ends. */
export const MAX_REQUEST_DAYS = 60;
/** How far back a sick day may start, in calendar days. */
export const SICK_BACKDATE_DAYS = 30;
/** The longest note, in characters, after trimming. */
export const MAX_NOTE_LENGTH = 500;

export const LEAVE_TYPES = ['VACATION', 'SICK', 'PERSONAL'] as const;
export type LeaveTypeName = (typeof LEAVE_TYPES)[number];
export type LeaveStatusName = 'PENDING' | 'APPROVED' | 'DENIED' | 'CANCELLED';

/** How each type reads in a sentence: "Vacation", "personal days". */
const TYPE_LABEL: Record<LeaveTypeName, string> = {
  VACATION: 'Vacation',
  SICK: 'Sick',
  PERSONAL: 'Personal',
};

/**
 * `LeaveRequestInput`, tidied: midday flags default to `false` (also when sent as `null`), and
 * the note is trimmed, with blank meaning no note. The `Date` scalar has already checked the dates.
 * Nothing here rejects a value; the rules below do, so the preview can report every problem.
 */
export const requestInputSchema = z.object({
  type: z.enum(LEAVE_TYPES),
  startDate: z.string(),
  endDate: z.string(),
  startsMidday: z
    .boolean()
    .nullish()
    .transform((value) => value ?? false),
  endsMidday: z
    .boolean()
    .nullish()
    .transform((value) => value ?? false),
  note: z
    .string()
    .nullish()
    .transform((value) => {
      const text = value?.trim() ?? '';
      return text === '' ? null : text;
    }),
});

export type RequestInput = z.output<typeof requestInputSchema>;

/** An existing request of the employee's that overlaps the one being checked. */
export type Overlap = {
  startDate: string;
  endDate: string;
  type: LeaveTypeName;
  status: LeaveStatusName;
};

/** What the cost, overlap and balance rules need, worked out from the database. */
export type RequestFacts = {
  /** Working half-days the request costs (`countHalfDays`). */
  halfDays: number;
  /** The earliest of the employee's PENDING or APPROVED requests that overlap it, if any. */
  overlap: Overlap | null;
  /** Half-days of this type left in the year the request starts in, before this request. */
  remainingHalfDays: number;
};

/** `Dec 23`, or `Jan 4, 2028` when the date isn't in the same year as `today`. */
export function formatRuleDate(iso: string, today: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    ...(yearOf(iso) === yearOf(today) ? {} : { year: 'numeric' }),
  }).format(date);
}

/** Half-days as days for a message: `2`, `0.5`, `1.5`. */
function days(halfDays: number): string {
  return String(halfDays / 2);
}

/**
 * The rules about the dates alone: order, how early and how late it may start, length and the
 * midday flags. At most one problem per field, the first rule that fails.
 *
 * @param input - The tidied input.
 * @param today - The company date.
 */
export function dateProblems(input: RequestInput, today: string): FieldErrors {
  const problems: FieldErrors = {};
  const { type, startDate, endDate, startsMidday, endsMidday } = input;

  if (endDate < startDate) {
    problems['endDate'] = "The end date can't be before the start date.";
  } else if (daysBetween(startDate, endDate) + 1 > MAX_REQUEST_DAYS) {
    problems['endDate'] =
      `Requests can be at most ${MAX_REQUEST_DAYS} days long. Split longer leave.`;
  }

  const earliest = type === 'SICK' ? addDays(today, -SICK_BACKDATE_DAYS) : today;
  if (startDate < earliest) {
    problems['startDate'] =
      type === 'SICK'
        ? `Sick days can start up to ${SICK_BACKDATE_DAYS} days ago.`
        : 'Pick today or a later date.';
  } else if (startDate > isoDate(yearOf(today) + 1, 12, 31)) {
    problems['startDate'] = 'You can request up to the end of next year.';
  }

  if (startDate === endDate && startsMidday && endsMidday) {
    problems['endsMidday'] =
      "A single day can't start and end at midday. Choose a half day instead.";
  }
  return problems;
}

/** The note rule. */
export function noteProblems(input: RequestInput): FieldErrors {
  return input.note !== null && input.note.length > MAX_NOTE_LENGTH
    ? { note: `Keep the note under ${MAX_NOTE_LENGTH} characters.` }
    : {};
}

/**
 * Whether the dates are good enough to cost, compare and charge. When they aren't, the rules that
 * depend on them are skipped, so a bad date gives one problem rather than a cascade.
 */
export function datesUsable(problems: FieldErrors): boolean {
  return !problems['startDate'] && !problems['endDate'] && !problems['endsMidday'];
}

/**
 * The rules that need the database: costs at least half a day, doesn't overlap the employee's own
 * pending or approved leave (by whole day), and fits the balance for the year it starts in.
 *
 * @param input - The tidied input.
 * @param facts - The cost, the first overlap and the balance left.
 * @param today - The company date, for writing dates in messages.
 */
export function costProblems(input: RequestInput, facts: RequestFacts, today: string): FieldErrors {
  const problems: FieldErrors = {};
  if (facts.halfDays <= 0) {
    problems['endDate'] = 'These dates are all weekends or holidays.';
    return problems;
  }
  if (facts.overlap) {
    // The first day both share.
    const shared =
      facts.overlap.startDate > input.startDate ? facts.overlap.startDate : input.startDate;
    problems['startDate'] =
      `You already have time off on ${formatRuleDate(shared, today)} ` +
      `(${TYPE_LABEL[facts.overlap.type]}, ${facts.overlap.status.toLowerCase()}).`;
  }
  if (facts.halfDays > facts.remainingHalfDays) {
    const left = Math.max(facts.remainingHalfDays, 0);
    const label = TYPE_LABEL[input.type].toLowerCase();
    problems['type'] =
      `You have ${days(left)} ${label} ${left === 2 ? 'day' : 'days'} left; ` +
      `this needs ${days(facts.halfDays)}.`;
  }
  return problems;
}

/** The generic overlap problem, for when the database's constraint catches a race. */
export const OVERLAP_PROBLEM: FieldErrors = {
  startDate: 'You already have time off on some of these days.',
};
