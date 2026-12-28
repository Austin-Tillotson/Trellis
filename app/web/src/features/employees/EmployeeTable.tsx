import { SearchX } from 'lucide-react';
import { useCallback, useRef } from 'react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DataTableScroll } from '../../components/ui/DataTableScroll';
import table from '../../components/ui/DataTable.module.css';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { classNames } from '../../lib/classNames';
import { companyToday } from '../../lib/dates';
import { useLoadMoreFocus } from '../../lib/useLoadMoreFocus';
import { EmployeeRow } from './EmployeeRow';
import styles from './EmployeeTable.module.css';
import type { EmployeeDirectory } from './useEmployeeDirectory';

/** Placeholder rows while the first page loads. */
const SKELETON_ROWS = 8;

type EmployeeTableProps = {
  directory: EmployeeDirectory;
  /** The open profile's employee ID, if any. */
  selectedId: string | undefined;
  /** The URL's search string (`?q=…`), kept on every profile link. */
  search: string;
  /** Whether any search or filter is set, for the empty state. */
  filtered: boolean;
  onClearFilters: () => void;
};

/**
 * The directory's table, in its states: skeleton rows on the first load, the rows (dimmed while
 * a changed filter loads), "No employees match", or an error with Retry. "Load more" under the
 * rows appends the next page.
 */
export function EmployeeTable({
  directory,
  selectedId,
  search,
  filtered,
  onClearFilters,
}: EmployeeTableProps) {
  // After the last page loads, Load more goes away: focus the first new row's link.
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const findRow = useCallback(
    (index: number) => bodyRef.current?.rows[index]?.querySelector<HTMLElement>('a'),
    [],
  );
  const beforeLoadMore = useLoadMoreFocus(directory.employees.length, findRow);

  if (directory.error) {
    return (
      <Card>
        <ErrorState title="Couldn't load employees" onRetry={directory.retry} />
      </Card>
    );
  }

  if (!directory.loading && directory.employees.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={SearchX}
          title="No employees match"
          action={
            filtered && (
              <Button onClick={onClearFilters} variant="primary">
                Clear filters
              </Button>
            )
          }
        >
          Try a different search, or remove a filter.
        </EmptyState>
      </Card>
    );
  }

  const busy = directory.loading || directory.refreshing;
  const today = companyToday();
  return (
    <>
      <Card flush>
        <DataTableScroll label="Employees">
          <table
            className={classNames(
              table['data-table'],
              styles['employee-table'],
              directory.refreshing && styles['employee-table--refreshing'],
            )}
            aria-busy={busy || undefined}
          >
            <caption className="visually-hidden">Employees</caption>
            <thead className={styles['employee-table__head']}>
              <tr>
                <th scope="col" className={table['data-table__head']}>
                  Name
                </th>
                <th
                  scope="col"
                  className={classNames(
                    table['data-table__head'],
                    styles['employee-table__department'],
                  )}
                >
                  Department
                </th>
                <th
                  scope="col"
                  className={classNames(
                    table['data-table__head'],
                    table['data-table__cell--hide-md'],
                  )}
                >
                  Location
                </th>
                <th
                  scope="col"
                  className={classNames(
                    table['data-table__head'],
                    table['data-table__cell--hide-md'],
                  )}
                >
                  Manager
                </th>
                <th
                  scope="col"
                  className={classNames(
                    table['data-table__head'],
                    table['data-table__cell--hide-md'],
                  )}
                >
                  Status
                </th>
              </tr>
            </thead>
            <tbody ref={bodyRef}>
              {directory.loading
                ? Array.from({ length: SKELETON_ROWS }, (_, index) => <SkeletonRow key={index} />)
                : directory.employees.map((employee) => (
                    <EmployeeRow
                      key={employee.id}
                      employee={employee}
                      to={`/employees/${employee.id}${search}`}
                      selected={employee.id === selectedId}
                      today={today}
                    />
                  ))}
            </tbody>
          </table>
        </DataTableScroll>
      </Card>
      {(directory.hasNextPage || directory.loadMoreFailed) && (
        <div className={styles['employee-table__more']}>
          {directory.loadMoreFailed && (
            <p role="alert" className={styles['employee-table__more-error']}>
              Couldn&apos;t load more employees.
            </p>
          )}
          <Button
            onClick={() => {
              beforeLoadMore();
              directory.loadMore();
            }}
            loading={directory.loadingMore}
          >
            {directory.loadMoreFailed ? 'Try again' : 'Load more'}
          </Button>
        </div>
      )}
    </>
  );
}

/** A placeholder row shaped like a real one. Hidden from screen readers (the table is busy). */
function SkeletonRow() {
  const hideMd = classNames(table['data-table__cell'], table['data-table__cell--hide-md']);
  return (
    <tr className={table['data-table__row']} aria-hidden="true">
      <td className={table['data-table__cell']}>
        <span className={styles['employee-table__skeleton-person']}>
          <Skeleton shape="circle" width={28} />
          <span className={styles['employee-table__skeleton-lines']}>
            <Skeleton width={128} height={12} />
            <Skeleton width={96} height={10} />
          </span>
        </span>
      </td>
      <td className={classNames(table['data-table__cell'], styles['employee-table__department'])}>
        <Skeleton width={96} height={12} />
      </td>
      <td className={hideMd}>
        <Skeleton width={80} height={12} />
      </td>
      <td className={hideMd}>
        <Skeleton width={104} height={12} />
      </td>
      <td className={hideMd}>
        <Skeleton width={88} height={12} />
      </td>
    </tr>
  );
}
