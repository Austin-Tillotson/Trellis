import type { PillTone } from '../../components/ui/Pill';
import type { Role } from '../../gql/graphql';

/**
 * How each role is shown: its label and the colour of its pill. A `Record` over every role, so
 * adding a role to the API's schema fails the typecheck here until it has a label.
 */
export const ROLE_DISPLAY: Record<Role, { label: string; tone: PillTone }> = {
  EMPLOYEE: { label: 'Employee', tone: 'neutral' },
  MANAGER: { label: 'Manager', tone: 'accent' },
  ADMIN: { label: 'Admin', tone: 'success' },
};

/** Roles that may have requests waiting on them: they see the Approvals tab and its counts. */
export const REVIEWER_ROLES: readonly Role[] = ['MANAGER', 'ADMIN'];

/** Roles that may write announcements: they see New post and the Mine filter. */
export const POSTER_ROLES: readonly Role[] = ['MANAGER', 'ADMIN'];

/**
 * Whether something limited to `roles` is shown to a person with `role`. The one rule for every
 * role-gated thing (nav items, dashboard widgets...):
 * - no `roles` means everyone sees it;
 * - otherwise only those roles do, so it stays hidden while the role isn't known yet (the `me`
 *   query is still loading).
 */
export function isVisibleTo(roles: readonly Role[] | undefined, role: Role | undefined): boolean {
  if (!roles) return true;
  return role !== undefined && roles.includes(role);
}
