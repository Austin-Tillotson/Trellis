import { useRef } from 'react';
import { useLocation, useParams } from 'react-router';
import { classNames } from '../../lib/classNames';
import { PageHeader } from '../../components/ui/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton';
import { DirectoryFilters } from './DirectoryFilters';
import { describeCompany, hasSelectFilter } from './directoryFilter';
import { EmployeeTable } from './EmployeeTable';
import styles from './EmployeesPage.module.css';
import { ProfilePanel } from './ProfilePanel';
import { useDirectoryParams } from './useDirectoryParams';
import { useEmployeeDirectory } from './useEmployeeDirectory';

/**
 * The Employees page, at `/employees` and `/employees/:employeeId`: the header, the filters, the
 * directory table and, with an employee in the path, their profile beside the table (or in a
 * drawer on narrow screens). The filters live in the URL's search params and the open profile in
 * its path, so both survive a refresh and can be shared.
 */
export function EmployeesPage() {
  const { employeeId } = useParams();
  const { search } = useLocation();
  const params = useDirectoryParams();
  const directory = useEmployeeDirectory(params);
  const filtered = Boolean(params.q?.trim()) || hasSelectFilter(params);
  const searchRef = useRef<HTMLInputElement>(null);

  /** The button that did this goes away, so focus moves to the search box. */
  function clearAll() {
    params.clearAll();
    searchRef.current?.focus();
  }

  return (
    <div
      className={classNames(
        styles['employees-page'],
        employeeId && styles['employees-page--with-panel'],
      )}
    >
      <PageHeader
        title="Employees"
        description={
          directory.options ? (
            describeCompany(directory.options)
          ) : (
            <Skeleton width={220} height={14} className={styles['employees-page__description']} />
          )
        }
      />
      <div className={styles['employees-page__layout']}>
        <div className={styles['employees-page__directory']}>
          <DirectoryFilters
            params={params}
            options={directory.options}
            activeFilters={directory.activeFilters}
            totalCount={directory.totalCount}
            searchRef={searchRef}
            onClearAll={clearAll}
          />
          <EmployeeTable
            directory={directory}
            selectedId={employeeId}
            search={search}
            filtered={filtered}
            onClearFilters={clearAll}
          />
        </div>
        <ProfilePanel employeeId={employeeId} />
      </div>
    </div>
  );
}
