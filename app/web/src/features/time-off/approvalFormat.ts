// Wording for the Approvals tab: each card's lines, the announcements after a decision, and the
// messages when a decision fails.
import { CombinedGraphQLErrors } from '@apollo/client';
import { LEAVE_TYPE_INFO } from '../../components/time-off/leaveTypes';
import type { ApprovalFieldsFragment } from '../../gql/graphql';
import { companyToday, daysBetween, formatDateRange } from '../../lib/dates';
import { workingDaysText } from './requestSummary';

/** How long ago the submitted line counts in days; older requests give their date instead. */
const MAX_DAYS_AGO = 30;

/** A timestamp's company date, written short: "Nov 28" ("Nov 28, 2025" in another year). */
export function companyDayText(timestamp: string, today: string = companyToday()): string {
  const day = companyToday(new Date(timestamp));
  return formatDateRange(day, day, today);
}

/**
 * When a request was submitted, by company date: "submitted today", "submitted yesterday",
 * "submitted 3 days ago" (up to 30 days), then "submitted Nov 3".
 */
export function submittedText(submittedAt: string, today: string = companyToday()): string {
  const ago = daysBetween(companyToday(new Date(submittedAt)), today);
  if (ago <= 0) return 'submitted today';
  if (ago === 1) return 'submitted yesterday';
  if (ago <= MAX_DAYS_AGO) return `submitted ${ago} days ago`;
  return `submitted ${companyDayText(submittedAt, today)}`;
}

/** The card's line under the name: "Dec 21 – 31 · 7 working days · submitted 2 days ago". */
export function approvalMeta(
  request: Pick<ApprovalFieldsFragment, 'startDate' | 'endDate' | 'days' | 'submittedAt'>,
  today: string = companyToday(),
): string {
  return [
    formatDateRange(request.startDate, request.endDate, today),
    workingDaysText(request.days),
    submittedText(request.submittedAt, today),
  ].join(' · ');
}

type Impact = NonNullable<ApprovalFieldsFragment['impact']>;

/** What approving leaves the requester: "4 of 20 days". */
export function balanceAfterText(impact: Pick<Impact, 'remainingAfter' | 'allowance'>): string {
  return `${impact.remainingAfter} of ${impact.allowance} days`;
}

/**
 * The working day in the range with the fewest of the requester's team in, as a label and value:
 * "Team on Dec 23" / "2 of 4 in". Null when no day in the range is a working day.
 */
export function teamImpact(
  impact: Pick<Impact, 'busiestDate' | 'teamIn' | 'teamSize'>,
  today: string = companyToday(),
): { label: string; value: string } | null {
  if (!impact.busiestDate) return null;
  return {
    label: `Team on ${formatDateRange(impact.busiestDate, impact.busiestDate, today)}`,
    value: `${impact.teamIn} of ${impact.teamSize} in`,
  };
}

/** The warning when the request overlaps the approver's own pending or approved leave. */
export const OVERLAP_TEXT = 'Overlaps with your own time off';

/** Whether the request's first day has come, so it's marked "Started". */
export function hasStarted(request: Pick<ApprovalFieldsFragment, 'startDate'>, today: string) {
  return request.startDate <= today;
}

type Requester = Pick<ApprovalFieldsFragment, 'type'> & {
  employee: Pick<ApprovalFieldsFragment['employee'], 'displayName'>;
};

/** "Nina Alvarez's vacation", for the buttons' names and the announcements. */
export function whoseLeave(request: Requester): string {
  return `${request.employee.displayName}'s ${LEAVE_TYPE_INFO[request.type].name.toLowerCase()}`;
}

/** Announced after a decision: "Approved Nina Alvarez's vacation" / "Denied …". */
export function decisionAnnouncement(decision: 'APPROVED' | 'DENIED', request: Requester): string {
  return `${decision === 'APPROVED' ? 'Approved' : 'Denied'} ${whoseLeave(request)}`;
}

export const APPROVE_FAILED = "Couldn't approve the request. Check your connection and try again.";
export const DENY_FAILED = "Couldn't deny the request. Check your connection and try again.";

/**
 * Why a decision failed, for the card or the deny dialog: the API's own message when the request
 * can't be decided any more (`CONFLICT`: "Already decided", or approving would go over the
 * balance; `NOT_FOUND`), else `fallback`. `conflict` says whether the queue should be refetched.
 */
export function decisionErrorFrom(
  error: unknown,
  fallback: string,
): { message: string; conflict: boolean } {
  if (CombinedGraphQLErrors.is(error)) {
    const known = error.errors.find((graphQLError) =>
      ['CONFLICT', 'NOT_FOUND'].includes(String(graphQLError.extensions?.code)),
    );
    if (known) return { message: known.message, conflict: true };
  }
  return { message: fallback, conflict: false };
}
