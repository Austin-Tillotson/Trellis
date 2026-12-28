import { Plus } from 'lucide-react';
import { useRef } from 'react';
import { useLocation } from 'react-router';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { DemoNotice } from '../../components/ui/DemoNotice';
import { PageHeader } from '../../components/ui/PageHeader';
import { AdminEmployeeFilters } from './AdminEmployeeFilters';
import { AdminEmployeeTable } from './AdminEmployeeTable';
import styles from './AdminEmployeesPage.module.css';
import { useAdminEmployeeParams } from './useAdminEmployeeParams';
import { useAdminEmployees } from './useAdminEmployees';

/**
 * Admin › Employees, at `/admin/employees`: every employee record, active or not, with search,
 * status and department filters kept in the URL, and Add employee. Only admins reach it (the
 * route is inside RequireRole); the API checks the role on every query too. A demo notice under the
 * header says changes are shared and reset nightly.
 */
export function AdminEmployeesPage() {
  const params = useAdminEmployeeParams();
  const list = useAdminEmployees(params);
  const filtered =
    Boolean(params.q?.trim()) || params.status !== 'ACTIVE' || params.department !== undefined;
  const searchRef = useRef<HTMLInputElement>(null);
  // The editor gets the list's filters, so its "← Employees" comes back to the same view.
  const { search } = useLocation();

  /** The button that did this goes away, so focus moves to the search box. */
  function clearAll() {
    params.clearAll();
    searchRef.current?.focus();
  }

  return (
    <div className={styles['admin-employees-page']}>
      <PageHeader
        title="Employees"
        description="Add, edit and deactivate employee records"
        actions={
          <ButtonLink to={`/admin/employees/new${search}`} variant="primary" icon={Plus}>
            Add employee
          </ButtonLink>
        }
      />
      <DemoNotice className={styles['admin-employees-page__notice']}>
        Changes here are visible to every visitor and reset every night.
      </DemoNotice>
      <AdminEmployeeFilters
        params={params}
        departments={list.departments}
        statusCounts={list.statusCounts}
        searchRef={searchRef}
      />
      <AdminEmployeeTable list={list} filtered={filtered} onClearFilters={clearAll} />
    </div>
  );
}
