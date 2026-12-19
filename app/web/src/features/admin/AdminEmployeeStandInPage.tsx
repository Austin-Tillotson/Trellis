import { useQuery } from '@apollo/client/react';
import { ArrowLeft } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Icon } from '../../components/ui/Icon';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pill } from '../../components/ui/Pill';
import { Skeleton } from '../../components/ui/Skeleton';
import { statusLabel } from './adminEmployeeList';
import styles from './AdminEmployeeStandInPage.module.css';
import { AdminEmployeeQuery } from './queries';

const COMING_SOON = 'Editing employees is coming soon.';

/**
 * Stand-in for the employee editor at `/admin/employees/new` and `/admin/employees/:employeeId`,
 * until 2.5.7 replaces it: "← Employees" (back to the list with its filters, which the list
 * passes along in the URL), the title ("Add employee", or the person's name and status) and a
 * line saying editing is coming. An ID that matches nobody gets "We couldn't find that employee".
 */
export function AdminEmployeeStandInPage() {
  const { employeeId } = useParams();
  const { search } = useLocation();
  const back = (
    <Link to={`/admin/employees${search}`} className={styles['admin-stand-in__back']}>
      <Icon icon={ArrowLeft} size={14} />
      Employees
    </Link>
  );

  return (
    <div className={styles['admin-stand-in']}>
      {back}
      {employeeId === undefined ? (
        <>
          <PageHeader title="Add employee" />
          <Card>
            <p className={styles['admin-stand-in__text']}>{COMING_SOON}</p>
          </Card>
        </>
      ) : (
        <EmployeeStandIn id={employeeId} backTo={`/admin/employees${search}`} />
      )}
    </div>
  );
}

/** The header and the coming-soon line for one employee, once their record loads. */
function EmployeeStandIn({ id, backTo }: { id: string; backTo: string }) {
  const { data, error, loading, refetch } = useQuery(AdminEmployeeQuery, { variables: { id } });

  if (error) {
    return (
      <Card>
        <ErrorState title="Couldn't load this employee" onRetry={() => void refetch()} />
      </Card>
    );
  }

  if (loading || !data) {
    return (
      <div className={styles['admin-stand-in__loading']} aria-busy="true">
        <Skeleton width={220} height={24} />
        <Skeleton width={96} height={18} />
      </div>
    );
  }

  const record = data.adminEmployee;
  if (!record) {
    return (
      <Card>
        <EmptyState
          title="We couldn't find that employee"
          action={<Link to={backTo}>Back to employees</Link>}
        >
          They may have been removed, or the link may be wrong.
        </EmptyState>
      </Card>
    );
  }

  return (
    <>
      <PageHeader
        title={record.employee.displayName}
        description={
          <Pill tone={record.status === 'ACTIVE' ? 'success' : 'neutral'}>
            {statusLabel(record.status, record.deactivatedAt)}
          </Pill>
        }
      />
      <Card>
        <p className={styles['admin-stand-in__text']}>{COMING_SOON}</p>
      </Card>
    </>
  );
}
