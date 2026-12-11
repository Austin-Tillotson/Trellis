import type { EmployeeFilter, EmployeeFilterOptionsQuery } from '../../gql/graphql';
import type { DirectoryParams, SelectFilterKey } from './useDirectoryParams';

export type FilterOptions = EmployeeFilterOptionsQuery['employeeFilterOptions'];

/** The API ignores shorter searches, so they aren't sent. */
export const MIN_SEARCH_LENGTH = 2;

/** A filter that is set and known, ready to show as a removable tag. */
export type ActiveFilter = {
  key: SelectFilterKey;
  /** What the tag says, e.g. "Engineering". */
  label: string;
};

/** The URL's select filters matched against the filter options. */
type ResolvedFilters = {
  departmentId?: string;
  location?: string;
  skillId?: string;
  active: ActiveFilter[];
};

/**
 * Looks up each select filter in the options. A value the options don't have (a department
 * that was renamed, a skill nobody has any more, a mistyped link) is dropped, the same as if
 * it weren't in the URL, rather than quietly returning no results.
 */
export function resolveFilters(params: DirectoryParams, options: FilterOptions): ResolvedFilters {
  const department = options.departments.find((o) => o.department.slug === params.department);
  const location = options.locations.find((o) => o.name === params.location);
  const skill = options.skills.find((o) => o.skill.id === params.skill);

  const active: ActiveFilter[] = [];
  if (department) active.push({ key: 'department', label: department.department.name });
  if (location) active.push({ key: 'location', label: location.name });
  if (skill) active.push({ key: 'skill', label: skill.skill.name });

  return {
    departmentId: department?.department.id,
    location: location?.name,
    skillId: skill?.skill.id,
    active,
  };
}

/** Whether the URL has a select filter, which can only be applied once the options are known. */
export function hasSelectFilter(params: DirectoryParams): boolean {
  return Boolean(params.department ?? params.location ?? params.skill);
}

/**
 * The `employees` query's filter for a search and the URL's filters. `options` is `undefined`
 * while the filter options are loading; with a select filter in the URL the result is then
 * `undefined` too, meaning "not ready yet" (querying without it would flash the wrong list).
 *
 * Only keys that are set are included, so equal filters always serialise the same way and
 * share their cached pages.
 */
export function buildEmployeeFilter(
  search: string | undefined,
  params: DirectoryParams,
  options: FilterOptions | undefined,
): EmployeeFilter | undefined {
  const filter: EmployeeFilter = {};
  const trimmed = search?.trim() ?? '';
  if (trimmed.length >= MIN_SEARCH_LENGTH) filter.search = trimmed;

  if (hasSelectFilter(params)) {
    if (!options) return undefined;
    const resolved = resolveFilters(params, options);
    if (resolved.departmentId) filter.departmentIds = [resolved.departmentId];
    if (resolved.location) filter.locations = [resolved.location];
    if (resolved.skillId) filter.skillIds = [resolved.skillId];
  }
  return filter;
}

/** "50 people across 7 departments", from the options' counts. */
export function describeCompany(options: FilterOptions): string {
  const people = options.departments.reduce((sum, option) => sum + option.count, 0);
  const departments = options.departments.filter((option) => option.count > 0).length;
  return `${people} ${people === 1 ? 'person' : 'people'} across ${departments} ${
    departments === 1 ? 'department' : 'departments'
  }`;
}

/** "14 employees", "1 employee". */
export function countLabel(count: number): string {
  return `${count} ${count === 1 ? 'employee' : 'employees'}`;
}
