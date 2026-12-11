import { NetworkStatus } from '@apollo/client';
import { skipToken, useQuery } from '@apollo/client/react';
import { useState } from 'react';
import type { EmployeeRowFieldsFragment } from '../../gql/graphql';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import {
  buildEmployeeFilter,
  hasSelectFilter,
  resolveFilters,
  type ActiveFilter,
  type FilterOptions,
} from './directoryFilter';
import { EmployeeFilterOptionsQuery, EmployeesQuery } from './queries';
import type { DirectoryParams } from './useDirectoryParams';

/** Employees per page, the first and each "Load more". */
export const PAGE_SIZE = 25;

/** How long typing must pause before the search reaches the query. */
export const SEARCH_DEBOUNCE_MS = 250;

export type EmployeeDirectory = {
  /** The filter choices and totals, once loaded. */
  options: FilterOptions | undefined;
  /** The URL's filters that are known, for the removable tags. */
  activeFilters: ActiveFilter[];
  /** The rows to show: the current results, or the previous ones while new ones load. */
  employees: readonly EmployeeRowFieldsFragment[];
  /** Matches for the whole filter, once the current results have loaded. */
  totalCount: number | undefined;
  /** Nothing to show yet: the first load. */
  loading: boolean;
  /** Showing the previous results while the ones for a changed filter load. */
  refreshing: boolean;
  /** Loading failed, with nothing to show. */
  error: boolean;
  hasNextPage: boolean;
  loadingMore: boolean;
  /** The last "Load more" failed; the rows already shown stay. */
  loadMoreFailed: boolean;
  loadMore: () => void;
  retry: () => void;
};

/**
 * The directory's data for the filters in the URL: the filter options (choices, counts and the
 * header's totals) and the matching employees, a page at a time.
 *
 * The search is debounced, so typing doesn't send a request per letter. A department, location
 * or skill in the URL is matched against the options first, so with one set, the employees
 * query waits for the options.
 */
export function useEmployeeDirectory(params: DirectoryParams): EmployeeDirectory {
  // Typing waits for a pause; an emptied search box applies at once (nothing left to wait for).
  const search = useDebouncedValue(params.q, SEARCH_DEBOUNCE_MS, { immediate: isBlank });
  const optionsResult = useQuery(EmployeeFilterOptionsQuery);
  const options = optionsResult.data?.employeeFilterOptions;
  const filter = buildEmployeeFilter(search, params, options);

  const result = useQuery(
    EmployeesQuery,
    filter ? { variables: { first: PAGE_SIZE, filter } } : skipToken,
  );

  // A failed "Load more" belongs to the list it happened on: it's remembered with that list's
  // filter, and forgotten as soon as the filter changes (during render, so no render shows it on
  // a different list).
  const filterKey = filter ? JSON.stringify(filter) : null;
  const [failedFilterKey, setFailedFilterKey] = useState<string | null>(null);
  if (failedFilterKey !== null && failedFilterKey !== filterKey) setFailedFilterKey(null);
  const loadMoreFailed = failedFilterKey !== null && failedFilterKey === filterKey;

  const current = result.data?.employees;
  const shown = current ?? result.previousData?.employees;
  // With a select filter in the URL, the employees wait for the options; if those failed, so
  // has the directory.
  const optionsBlocked = optionsResult.error !== undefined && hasSelectFilter(params);
  const error = (result.error !== undefined || optionsBlocked) && current === undefined;

  return {
    options,
    activeFilters: options ? resolveFilters(params, options).active : [],
    employees: shown?.edges.map((edge) => edge.node) ?? [],
    totalCount: current?.totalCount,
    loading: !error && shown === undefined,
    refreshing: !error && current === undefined && shown !== undefined,
    error,
    hasNextPage: current?.pageInfo.hasNextPage ?? false,
    loadingMore: result.networkStatus === NetworkStatus.fetchMore,
    loadMoreFailed,
    loadMore: () => {
      const after = current?.pageInfo.endCursor;
      if (!after) return;
      setFailedFilterKey(null);
      result.fetchMore({ variables: { after } }).catch(() => setFailedFilterKey(filterKey));
    },
    retry: () => {
      if (optionsResult.error) void optionsResult.refetch().catch(() => undefined);
      if (result.error) void result.refetch().catch(() => undefined);
    },
  };
}

function isBlank(value: string | undefined): boolean {
  return !value?.trim();
}
