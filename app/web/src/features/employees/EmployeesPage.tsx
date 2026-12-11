import { useRef } from 'react';
import { useLocation, useParams } from 'react-router';
import { PageHeader } from '../../components/ui/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton';
import { DirectoryFilters } from './DirectoryFilters';
import { describeCompany, hasSelectFilter } from './directoryFilter';
import { EmployeeTable } from './EmployeeTable';
import styles from './EmployeesPage.module.css';
import { useDirectoryParams } from './useDirectoryParams';
import { useEmployeeDirectory } from './useEmployeeDirectory';

/**
 * The Employees page, at `/employees` and `/employees/:employeeId`: the header, the filters and
 * the directory table. The filters live in the URL's search params and the open profile in its
 * path, so both survive a refresh and can be shared. (The profile panel itself comes in 2.1.8;
 * for now the open profile's row is highlighted.)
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
    <div className={styles['employees-page']}>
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
  );
}
