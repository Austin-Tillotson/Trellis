// The admin employee list's pure logic: the query's filter from the URL, and how a row's role
// and status read.
import type {
  AdminEmployeeFilter,
  AdminEmployeeFormOptionsQuery,
  AdminEmployeeStatusFilter,
  EmployeeStatus,
} from '../../gql/graphql';
import { formatMomentDate } from '../../lib/dates';
import type { AdminEmployeeParams } from './useAdminEmployeeParams';

export type AdminDepartment =
  AdminEmployeeFormOptionsQuery['adminEmployeeFormOptions']['departments'][number];

/**
 * The `adminEmployees` filter for a search and the URL's filters. `departments` is `undefined`
 * while they load; with a department in the URL the result is then `undefined` too ("not ready
 * yet"), so the list never flashes the unfiltered results. A department slug that matches none
 * counts as not set, as in the directory. Only set keys are included, so equal filters share
 * their cached pages.
 */
export function buildAdminEmployeeFilter(
  search: string | undefined,
  params: Pick<AdminEmployeeParams, 'status' | 'department'>,
  departments: readonly AdminDepartment[] | undefined,
): AdminEmployeeFilter | undefined {
  const filter: AdminEmployeeFilter = { status: params.status };
  const trimmed = search?.trim() ?? '';
  // The admin search works from one letter (unlike the directory's two).
  if (trimmed !== '') filter.search = trimmed;
  if (params.department) {
    if (!departments) return undefined;
    const department = departments.find((d) => d.slug === params.department);
    if (department) filter.departmentId = department.id;
  }
  return filter;
}

/** The status switch's options, in order. */
export const STATUS_OPTIONS: readonly { value: AdminEmployeeStatusFilter; label: string }[] = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'DEACTIVATED', label: 'Deactivated' },
  { value: 'ALL', label: 'All' },
];

export type StatusCounts = { active: number; deactivated: number; all: number };

/** "Active (50)", or just "Active" before the counts load. */
export function statusOptionLabel(
  value: AdminEmployeeStatusFilter,
  label: string,
  counts: StatusCounts | undefined,
): string {
  if (!counts) return label;
  const count = { ACTIVE: counts.active, DEACTIVATED: counts.deactivated, ALL: counts.all }[value];
  return `${label} (${count})`;
}

/**
 * A row's status pill: "Active", or "Deactivated Sep 3" ("Deactivated Jul 22, 2025" outside the
 * current year), in the company's time zone.
 */
export function statusLabel(
  status: EmployeeStatus,
  deactivatedAt: string | null | undefined,
  now: Date = new Date(),
): string {
  if (status === 'ACTIVE') return 'Active';
  return deactivatedAt ? `Deactivated ${formatMomentDate(deactivatedAt, now)}` : 'Deactivated';
}

/** "Showing 25 of 48", "Showing 1 of 1". */
export function showingLabel(shown: number, total: number): string {
  return `Showing ${shown} of ${total}`;
}
