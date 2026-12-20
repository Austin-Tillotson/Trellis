import { NetworkStatus } from '@apollo/client';
import { skipToken, useQuery } from '@apollo/client/react';
import { useState } from 'react';
import type { AdminEmployeeRowFieldsFragment } from '../../gql/graphql';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import {
  buildAdminEmployeeFilter,
  type AdminDepartment,
  type StatusCounts,
} from './adminEmployeeList';
import { AdminEmployeeFormOptionsQuery, AdminEmployeesQuery } from './queries';
import type { AdminEmployeeParams } from './useAdminEmployeeParams';

/** Employees per page, the first and each "Load more". */
export const PAGE_SIZE = 25;

/** How long typing must pause before the search reaches the query (as in the directory). */
export const SEARCH_DEBOUNCE_MS = 250;

export type AdminEmployeeList = {
  /** Every department, once loaded, for the department filter. */
  departments: readonly AdminDepartment[] | undefined;
  /** The rows to show: the current results, or the previous ones while new ones load. */
  employees: readonly AdminEmployeeRowFieldsFragment[];
  /** Matches for the whole filter, once the current results have loaded. */
  totalCount: number | undefined;
  /** Matches per status for the same search and department, once loaded. */
  statusCounts: StatusCounts | undefined;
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
 * The admin list's data for the filters in the URL: every department (for the filter) and the
 * matching employees, a page at a time. The search is debounced; with a department in the URL,
 * the list waits for the departments, to look up its ID.
 */
export function useAdminEmployees(params: AdminEmployeeParams): AdminEmployeeList {
  // Typing waits for a pause; an emptied search box applies at once.
  const search = useDebouncedValue(params.q, SEARCH_DEBOUNCE_MS, { immediate: isBlank });
  const optionsResult = useQuery(AdminEmployeeFormOptionsQuery);
  const departments = optionsResult.data?.adminEmployeeFormOptions.departments;
  const filter = buildAdminEmployeeFilter(search, params, departments);

  const result = useQuery(
    AdminEmployeesQuery,
    filter ? { variables: { first: PAGE_SIZE, filter } } : skipToken,
  );

  // A failed "Load more" belongs to the list it happened on, and is forgotten when the filter
  // changes (during render, so no render shows it on a different list).
  const filterKey = filter ? JSON.stringify(filter) : null;
  const [failedFilterKey, setFailedFilterKey] = useState<string | null>(null);
  if (failedFilterKey !== null && failedFilterKey !== filterKey) setFailedFilterKey(null);
  const loadMoreFailed = failedFilterKey !== null && failedFilterKey === filterKey;

  const current = result.data?.adminEmployees;
  const shown = current ?? result.previousData?.adminEmployees;
  // With a department in the URL, the list waits for the departments; if those failed, so has it.
  const optionsBlocked = optionsResult.error !== undefined && params.department !== undefined;
  const error = (result.error !== undefined || optionsBlocked) && current === undefined;

  return {
    departments,
    employees: shown?.edges.map((edge) => edge.node) ?? [],
    totalCount: current?.totalCount,
    statusCounts: current?.statusCounts,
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
