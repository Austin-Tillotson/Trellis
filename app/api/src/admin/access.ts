// Who may use Admin. Every admin query and mutation calls `requireAdmin` before anything else; the
// web app's route guard and hidden nav are only a convenience.
import type { EmployeeRow } from '../db/schema';
import { forbidden } from '../graphql/errors';

export const ADMINS_ONLY = 'Only admins can manage employees.';

/**
 * Lets the request continue only if the signed-in employee is an admin.
 *
 * @param viewer - The signed-in employee (`ctx.viewer`).
 * @throws A `FORBIDDEN` error ({@link ADMINS_ONLY}) for anyone else.
 */
export function requireAdmin(viewer: Pick<EmployeeRow, 'role'>): void {
  if (viewer.role !== 'ADMIN') throw forbidden(ADMINS_ONLY);
}
