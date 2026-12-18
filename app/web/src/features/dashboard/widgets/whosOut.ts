// The Who's out widget's rules, as plain functions: which week it shows. Kept apart from the
// component so they're easy to test at any moment of the week.
import { addDays, companyHour, companyToday, dayOfWeek } from '../../../lib/dates';

/** From this hour on Friday (company time), the widget looks at next week. */
const FRIDAY_SWITCH_HOUR = 12;

export type WhosOutWeek = {
  /** The Monday and Friday shown, as ISO dates. */
  monday: string;
  friday: string;
  /** Whether it's next week: from Friday afternoon, and over the weekend. */
  next: boolean;
};

/**
 * The working week Who's out shows: Monday to Friday of this week, or of next week from Friday
 * afternoon (12:00 company time) and over the weekend, when this week is nearly over.
 */
export function whosOutWeek(now: Date = new Date()): WhosOutWeek {
  const today = companyToday(now);
  const day = dayOfWeek(today);
  const next = day === 6 || day === 0 || (day === 5 && companyHour(now) >= FRIDAY_SWITCH_HOUR);
  // Days back to this week's Monday: 0 on Monday … 6 on Sunday.
  const thisMonday = addDays(today, -((day + 6) % 7));
  const monday = next ? addDays(thisMonday, 7) : thisMonday;
  return { monday, friday: addDays(monday, 4), next };
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const;

/** One absence as `whosOut` returns it, with who it is. */
type Absence = {
  startDate: string;
  endDate: string;
  employee: { id: string; displayName: string };
};

export type WhosOutRow<P> = {
  person: P;
  /** "Mon – Wed", "Mon, Thu – Fri", "Thu" or "All week". */
  days: string;
};

/**
 * Who's out in the week, one row per person: the weekdays they're out, from all their absences,
 * clipped to Monday–Friday. Days in a row are written as runs ("Mon, Thu – Fri"), and every day
 * as "All week". Ordered by their first day out, then by name.
 */
export function whosOutRows<A extends Absence>(
  absences: readonly A[],
  week: Pick<WhosOutWeek, 'monday'>,
): WhosOutRow<A['employee']>[] {
  const byPerson = new Map<string, { person: A['employee']; out: boolean[] }>();
  for (const absence of absences) {
    const entry = byPerson.get(absence.employee.id) ?? {
      person: absence.employee,
      out: [false, false, false, false, false],
    };
    for (let day = 0; day < WEEKDAYS.length; day += 1) {
      const date = addDays(week.monday, day);
      if (absence.startDate <= date && date <= absence.endDate) entry.out[day] = true;
    }
    byPerson.set(absence.employee.id, entry);
  }
  return [...byPerson.values()]
    .filter(({ out }) => out.includes(true))
    .toSorted(
      (a, b) =>
        a.out.indexOf(true) - b.out.indexOf(true) ||
        a.person.displayName.localeCompare(b.person.displayName),
    )
    .map(({ person, out }) => ({ person, days: daysText(out) }));
}

/** The days out as runs: [T, F, F, T, T] → "Mon, Thu – Fri"; all five → "All week". */
function daysText(out: readonly boolean[]): string {
  if (out.every(Boolean)) return 'All week';
  const runs: string[] = [];
  let start = -1;
  out.forEach((isOut, day) => {
    if (isOut && start === -1) start = day;
    const runEnds = isOut && (day === out.length - 1 || !out[day + 1]);
    if (runEnds) {
      runs.push(start === day ? WEEKDAYS[day]! : `${WEEKDAYS[start]!} – ${WEEKDAYS[day]!}`);
      start = -1;
    }
  });
  return runs.join(', ');
}
