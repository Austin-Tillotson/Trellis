import { SearchX } from 'lucide-react';
import { useCallback, useRef } from 'react';
import { useLocation } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DataTableScroll } from '../../components/ui/DataTableScroll';
import table from '../../components/ui/DataTable.module.css';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { classNames } from '../../lib/classNames';
import { useLoadMoreFocus } from '../../lib/useLoadMoreFocus';
import { showingLabel } from './adminEmployeeList';
import { AdminEmployeeRow } from './AdminEmployeeRow';
import styles from './AdminEmployeeTable.module.css';
import type { AdminEmployeeList } from './useAdminEmployees';

/** Placeholder rows while the first page loads. */
const SKELETON_ROWS = 8;

type AdminEmployeeTableProps = {
  list: AdminEmployeeList;
  /** Whether any search or filter is set, for the empty state's Clear filters. */
  filtered: boolean;
  onClearFilters: () => void;
};

/** Column headings, in order. Manager and Role drop out below 1100px, as in the directory. */
const COLUMNS: readonly { label: string; className?: string }[] = [
  { label: 'Name' },
  { label: 'Job title' },
  { label: 'Department' },
  { label: 'Manager', className: table['data-table__cell--hide-md'] },
  { label: 'Role', className: table['data-table__cell--hide-md'] },
  { label: 'Status' },
];

/**
 * The admin employee table, in its states: skeleton rows on the first load, the rows (dimmed
 * while a changed filter loads), "No employees match", or an error with Retry. Under the rows,
 * "Showing 25 of 48" and Load more for the next page.
 */
export function AdminEmployeeTable({ list, filtered, onClearFilters }: AdminEmployeeTableProps) {
  // Records carry the list's filters, so their "← Employees" comes back to the same view.
  const { search } = useLocation();
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const findRow = useCallback(
    (index: number) => bodyRef.current?.rows[index]?.querySelector<HTMLElement>('a'),
    [],
  );
  const beforeLoadMore = useLoadMoreFocus(list.employees.length, findRow);
  if (list.error) {
    return (
      <Card>
        <ErrorState title="Couldn't load employees" onRetry={list.retry} />
      </Card>
    );
  }

  if (!list.loading && list.employees.length === 0) {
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

  const busy = list.loading || list.refreshing;
  return (
    <>
      <Card flush>
        <DataTableScroll label="Employees">
          <table
            className={classNames(
              table['data-table'],
              styles['admin-employee-table'],
              list.refreshing && styles['admin-employee-table--refreshing'],
            )}
            aria-busy={busy || undefined}
          >
            <caption className="visually-hidden">Employees</caption>
            <thead className={styles['admin-employee-table__head']}>
              <tr>
                {COLUMNS.map((column) => (
                  <th
                    key={column.label}
                    scope="col"
                    className={classNames(table['data-table__head'], column.className)}
                  >
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody ref={bodyRef}>
              {list.loading
                ? Array.from({ length: SKELETON_ROWS }, (_, index) => <SkeletonRow key={index} />)
                : list.employees.map((employee) => (
                    <AdminEmployeeRow
                      key={employee.id}
                      employee={employee}
                      to={`/admin/employees/${employee.id}${search}`}
                    />
                  ))}
            </tbody>
          </table>
        </DataTableScroll>
      </Card>
      <div className={styles['admin-employee-table__more']}>
        <p className={styles['admin-employee-table__showing']} aria-live="polite">
          {list.totalCount === undefined
            ? ''
            : showingLabel(list.employees.length, list.totalCount)}
        </p>
        {list.loadMoreFailed && (
          <p role="alert" className={styles['admin-employee-table__more-error']}>
            Couldn&apos;t load more employees.
          </p>
        )}
        {(list.hasNextPage || list.loadMoreFailed) && (
          <Button
            onClick={() => {
              beforeLoadMore();
              list.loadMore();
            }}
            loading={list.loadingMore}
          >
            {list.loadMoreFailed ? 'Try again' : 'Load more'}
          </Button>
        )}
      </div>
    </>
  );
}

/** A placeholder row shaped like a real one. Hidden from screen readers (the table is busy). */
function SkeletonRow() {
  const cell = table['data-table__cell'];
  const hideMd = classNames(cell, table['data-table__cell--hide-md']);
  return (
    <tr
      className={classNames(table['data-table__row'], styles['admin-employee-table__row'])}
      aria-hidden="true"
    >
      <td className={classNames(cell, styles['admin-employee-table__name'])}>
        <span className={styles['admin-employee-table__skeleton-person']}>
          <Skeleton shape="circle" width={28} />
          <span className={styles['admin-employee-table__skeleton-lines']}>
            <Skeleton width={128} height={12} />
            <Skeleton width={160} height={10} />
          </span>
        </span>
      </td>
      <td className={classNames(cell, styles['admin-employee-table__title'])}>
        <Skeleton width={120} height={12} />
      </td>
      <td className={classNames(cell, styles['admin-employee-table__department'])}>
        <Skeleton width={96} height={12} />
      </td>
      <td className={hideMd}>
        <Skeleton width={104} height={12} />
      </td>
      <td className={hideMd}>
        <Skeleton width={64} height={18} />
      </td>
      <td className={classNames(cell, styles['admin-employee-table__status'])}>
        <Skeleton width={72} height={18} />
      </td>
    </tr>
  );
}
