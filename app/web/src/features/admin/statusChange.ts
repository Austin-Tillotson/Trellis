// What the deactivate and reactivate dialogs say and how they read the API's answers: pure
// functions, so the wording and the error handling are tested apart from the dialogs.
import { CombinedGraphQLErrors } from '@apollo/client';
import type { AdminEmployeeRecordFieldsFragment, DeactivationImpactQuery } from '../../gql/graphql';

export type DeactivationImpact = DeactivationImpactQuery['deactivationImpact'];

/** The API's messages for a missing choice, so the dialogs can say the same before sending. */
export const CHOOSE_REASSIGN_TARGET = 'Choose who their direct reports will report to.';
export const OLD_MANAGER_INACTIVE = 'Their old manager is no longer active. Choose a new manager.';

export const REMOVED_LINE =
  "They'll be removed from the directory, org chart and Who's out. Their past time off and posts stay.";

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "2 direct reports need a new manager", or null with none. */
export function reportsLine(impact: DeactivationImpact): string | null {
  const n = impact.activeDirectReports.length;
  if (n === 0) return null;
  return `${count(n, 'direct report needs', 'direct reports need')} a new manager`;
}

/**
 * What else deactivating will do, one line per count that isn't zero: their own pending requests
 * are cancelled, those waiting on them move to the new manager, approved days off stay.
 */
export function impactLines(impact: DeactivationImpact): string[] {
  const lines: string[] = [];
  const { pendingRequestCount, waitingOnThemCount, upcomingApprovedCount } = impact;
  if (pendingRequestCount > 0) {
    lines.push(
      `${count(pendingRequestCount, 'pending request', 'pending requests')} will be cancelled.`,
    );
  }
  if (waitingOnThemCount > 0) {
    lines.push(
      `${count(waitingOnThemCount, 'pending request', 'pending requests')} from their reports will move to the new manager.`,
    );
  }
  if (upcomingApprovedCount > 0) {
    lines.push(
      `${count(upcomingApprovedCount, 'upcoming approved day off stays', 'upcoming approved days off stay')} as they are.`,
    );
  }
  return lines;
}

/**
 * Whether someone's old manager has left. `AdminEmployee.manager` names them either way, while
 * the employee's own `manager` link is null once that manager is inactive.
 */
export function oldManagerInactive(record: AdminEmployeeRecordFieldsFragment): boolean {
  return record.manager !== null && record.employee.manager === null;
}

/** What a failed deactivate or reactivate should show. */
export type StatusFailure =
  /** A problem with the chosen manager, shown under the picker. */
  | { kind: 'field'; message: string }
  /**
   * The record or the reporting lines changed under the dialog (`CONFLICT`), or the change isn't
   * allowed (`FORBIDDEN`): a banner, and the dialog loads what's true now.
   */
  | { kind: 'stale'; message: string }
  /** Anything else (the network): a banner. */
  | { kind: 'banner'; message: string }
  | { kind: 'notFound' };

const FAILED = "Couldn't save. Check your connection and try again.";

/**
 * Reads a failed deactivate or reactivate. `field` is the picker's input name in the API's
 * `fieldErrors`: `reassignReportsTo` for deactivate, `managerId` for reactivate.
 */
export function statusFailureFrom(
  error: unknown,
  field: 'reassignReportsTo' | 'managerId',
): StatusFailure {
  if (CombinedGraphQLErrors.is(error)) {
    for (const graphQLError of error.errors) {
      const { code, fieldErrors } = graphQLError.extensions ?? {};
      if (code === 'NOT_FOUND') return { kind: 'notFound' };
      if (code === 'CONFLICT' || code === 'FORBIDDEN') {
        return { kind: 'stale', message: graphQLError.message };
      }
      if (code !== 'BAD_USER_INPUT') continue;
      const message =
        typeof fieldErrors === 'object' && fieldErrors !== null
          ? (fieldErrors as Record<string, unknown>)[field]
          : undefined;
      if (typeof message === 'string') return { kind: 'field', message };
      return { kind: 'banner', message: graphQLError.message };
    }
  }
  return { kind: 'banner', message: FAILED };
}
