// The words in the request dialog's summary: what the request costs, which holidays it skips,
// who else is out and who decides. Plain functions, so they're easy to test.
import { formatDateRange } from '../../lib/dates';

/** "5 working days", "1 working day", "0.5 working days". */
export function workingDaysText(days: number): string {
  return `${days} working ${days === 1 ? 'day' : 'days'}`;
}

/** Names joined as people write them: "A", "A and B", "A, B and C". */
function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** "no holidays in range", "Christmas Day isn't counted", "Christmas Day and … aren't counted". */
export function holidaysText(holidays: readonly { name: string }[]): string {
  if (holidays.length === 0) return 'no holidays in range';
  const names = joinNames(holidays.map((holiday) => holiday.name));
  return holidays.length === 1 ? `${names} isn't counted` : `${names} aren't counted`;
}

/** How many teammates the heads-up names before summing up the rest. */
export const MAX_NAMED_TEAMMATES = 3;

type TeammateOut = { employee: { displayName: string }; startDate: string; endDate: string };

/**
 * The heads-up's sentences: "Ravi Kumar is also out Feb 17 – 18." for up to three teammates, each
 * with only the days that overlap the request, then "2 more teammates are also out." Empty when
 * nobody is.
 */
export function teammatesOutLines(
  absences: readonly TeammateOut[],
  request: { startDate: string; endDate: string },
  today: string,
): string[] {
  const lines = absences.slice(0, MAX_NAMED_TEAMMATES).map((absence) => {
    const from = absence.startDate > request.startDate ? absence.startDate : request.startDate;
    const to = absence.endDate < request.endDate ? absence.endDate : request.endDate;
    return `${absence.employee.displayName} is also out ${formatDateRange(from, to, today)}.`;
  });
  const more = absences.length - MAX_NAMED_TEAMMATES;
  if (more > 0) {
    lines.push(`${more} more ${more === 1 ? 'teammate is' : 'teammates are'} also out.`);
  }
  return lines;
}

/** Who decides: "Your request will go to Marcus Lee for approval.", or approved automatically. */
export function approverLine(approver: { displayName: string } | null): string {
  return approver
    ? `Your request will go to ${approver.displayName} for approval.`
    : 'It will be approved automatically.';
}

/** The announcement once it's sent: "Request sent to Jordan Reyes". */
export function sentAnnouncement(approver: { displayName: string } | null): string {
  return approver ? `Request sent to ${approver.displayName}` : 'Request approved automatically';
}
