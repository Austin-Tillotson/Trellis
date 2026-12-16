// Turning the time off tables' database errors into the errors a client can act on.

/** The exclusion constraint that stops one employee's pending and approved leave overlapping. */
export const OVERLAP_CONSTRAINT = 'leave_requests_no_overlap';

/** The Postgres error fields we read. Drizzle wraps the driver's error and keeps it as `cause`. */
type PgErrorFields = { code?: unknown; constraint?: unknown; cause?: unknown };

/**
 * Whether `error` is the overlap constraint firing (`23P01`, exclusion violation). That happens
 * when two submissions race past the API's own overlap check: the database keeps only one.
 */
export function isOverlapViolation(error: unknown): boolean {
  for (let e = error; e && typeof e === 'object'; e = (e as PgErrorFields).cause) {
    const { code, constraint } = e as PgErrorFields;
    if (code === '23P01' && constraint === OVERLAP_CONSTRAINT) return true;
  }
  return false;
}
