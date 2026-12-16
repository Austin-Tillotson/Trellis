// Plain helpers for the Time off page, kept apart from the components so they're easy to test.
import type { LeaveRequestsWhen, MyLeaveRequestFieldsFragment, Role } from '../../gql/graphql';
import { companyToday, formatDateRange } from '../../lib/dates';
import { LEAVE_TYPE_INFO } from '../../components/time-off/leaveTypes';

/** Roles that see the Approvals tab: they may have requests waiting on them. */
export const REVIEWER_ROLES: readonly Role[] = ['MANAGER', 'ADMIN'];

/**
 * The page header's description. Reviewers (whoever sees the Approvals tab) also review their
 * team's requests.
 */
export function timeOffDescription(reviewer: boolean): string {
  return reviewer ? "Plan leave and review your team's requests" : 'Plan and track your leave';
}

/** The My requests filter, kept in the URL as `?when=`. */
export const WHEN_OPTIONS: readonly { value: LeaveRequestsWhen; label: string }[] = [
  { value: 'UPCOMING', label: 'Upcoming' },
  { value: 'PAST', label: 'Past' },
  { value: 'ALL', label: 'All' },
];

/** `?when=` as a filter: `past` and `all` (any case); anything else is upcoming. */
export function parseWhen(param: string | null): LeaveRequestsWhen {
  const upper = param?.toUpperCase();
  return upper === 'PAST' || upper === 'ALL' ? upper : 'UPCOMING';
}

/** The empty-list title for each filter. */
export const EMPTY_TITLE: Readonly<Record<LeaveRequestsWhen, string>> = {
  UPCOMING: 'No upcoming time off',
  PAST: 'No past time off',
  ALL: 'No time off yet',
};

/** The line under each empty-list title. Past lists only requests that are over. */
export const EMPTY_TEXT: Readonly<Record<LeaveRequestsWhen, string>> = {
  UPCOMING: 'Requests you make will show up here.',
  PAST: 'Requests you make will show up here once they’re over.',
  ALL: 'Requests you make will show up here.',
};

const quoted = (text: string) => `“${text}”`;

/** A timestamp's company date, written short: "Nov 28" ("Nov 28, 2025" in another year). */
function companyDay(timestamp: string, today: string): string {
  const day = companyToday(new Date(timestamp));
  return formatDateRange(day, day, today);
}

type RequestLine = Pick<
  MyLeaveRequestFieldsFragment,
  'status' | 'note' | 'submittedAt' | 'approver' | 'decidedBy' | 'decisionNote' | 'cancelledAt'
>;

/**
 * The line under a request's dates:
 *
 * - pending: "Submitted Nov 28 · “Family trip”" (the note only when there is one)
 * - approved: "Approved by Marcus Lee", with the decision note when there is one; "Approved
 *   automatically" when there was no approver
 * - denied: "Denied · “Release week, can we move this?”"
 * - cancelled: "Cancelled Dec 2"
 */
export function requestDetail(request: RequestLine, today: string = companyToday()): string {
  switch (request.status) {
    case 'PENDING': {
      const submitted = companyDay(request.submittedAt, today);
      return request.note
        ? `Submitted ${submitted} · ${quoted(request.note)}`
        : `Submitted ${submitted}`;
    }
    case 'APPROVED': {
      if (!request.approver) return 'Approved automatically';
      const by = request.decidedBy ? `Approved by ${request.decidedBy.displayName}` : 'Approved';
      return request.decisionNote ? `${by} · ${quoted(request.decisionNote)}` : by;
    }
    case 'DENIED':
      return request.decisionNote ? `Denied · ${quoted(request.decisionNote)}` : 'Denied';
    case 'CANCELLED':
      return request.cancelledAt
        ? `Cancelled ${companyDay(request.cancelledAt, today)}`
        : 'Cancelled';
  }
}

/** Whether the line quotes someone's text (a note or reason), which may be cut off on screen. */
export function detailQuotes(request: RequestLine): boolean {
  switch (request.status) {
    case 'PENDING':
      return Boolean(request.note);
    case 'APPROVED':
      // An automatic approval's line is fixed, note or not.
      return Boolean(request.approver && request.decisionNote);
    case 'DENIED':
      return Boolean(request.decisionNote);
    case 'CANCELLED':
      return false;
  }
}

/** Which half days a request has, for the "½" marker's tooltip; null for whole days only. */
export function halfDayText(
  request: Pick<
    MyLeaveRequestFieldsFragment,
    'startDate' | 'endDate' | 'startsMidday' | 'endsMidday'
  >,
): string | null {
  const { startDate, endDate, startsMidday, endsMidday } = request;
  if (startDate === endDate && (startsMidday || endsMidday)) {
    return startsMidday ? 'Afternoon only' : 'Morning only';
  }
  if (startsMidday && endsMidday) return 'Starts and ends at midday';
  if (startsMidday) return 'Starts at midday';
  if (endsMidday) return 'Ends at midday';
  return null;
}

/** "your vacation request for Dec 22 – Jan 2", for the cancel dialog and announcements. */
export function describeRequest(
  request: Pick<MyLeaveRequestFieldsFragment, 'type' | 'startDate' | 'endDate'>,
  today: string = companyToday(),
): string {
  const type = LEAVE_TYPE_INFO[request.type].name.toLowerCase();
  return `your ${type} request for ${formatDateRange(request.startDate, request.endDate, today)}`;
}

/**
 * The link that opens the request dialog: the current search string with `request=new` added,
 * so the page's other state (`?when=`) survives.
 */
export function requestTimeOffHref(search: URLSearchParams | string): string {
  const params = new URLSearchParams(search);
  params.set('request', 'new');
  return `?${params.toString()}`;
}

const MONTH = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' });
const WEEKDAY_LONG = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' });

/** A holiday's date block and second line: "Dec", "24" and "Thursday". */
export function holidayParts(date: string): { month: string; day: string; weekday: string } {
  const utc = new Date(`${date}T00:00:00Z`);
  return {
    month: MONTH.format(utc),
    day: String(utc.getUTCDate()),
    weekday: WEEKDAY_LONG.format(utc),
  };
}
