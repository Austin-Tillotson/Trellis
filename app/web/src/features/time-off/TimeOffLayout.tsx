import { skipToken, useQuery } from '@apollo/client/react';
import { Inbox, Plus, User } from 'lucide-react';
import { Outlet, useSearchParams } from 'react-router';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { PageHeader } from '../../components/ui/PageHeader';
import { Tabs } from '../../components/ui/Tabs';
import type { TabItem } from '../../components/ui/activeTab';
import { isVisibleTo } from '../viewer/roles';
import { useViewer } from '../viewer/useViewer';
import { PendingApprovalCountQuery } from './queries';
import { REVIEWER_ROLES, requestTimeOffHref, timeOffDescription } from './timeOffFormat';
import styles from './TimeOffLayout.module.css';

/**
 * The Time off page around its tabs: the header ("Time off" and Request time off), then My time
 * off, plus Approvals with its count for managers and admins, and the open tab's view.
 */
export function TimeOffLayout() {
  const [searchParams] = useSearchParams();
  const role = useViewer().viewer?.role;
  const reviewer = isVisibleTo(REVIEWER_ROLES, role);
  const pending = useQuery(PendingApprovalCountQuery, reviewer ? {} : skipToken).data
    ?.pendingApprovalCount;

  const tabs: TabItem[] = [{ label: 'My time off', to: '/time-off', icon: User, end: true }];
  if (reviewer) {
    tabs.push({
      label: 'Approvals',
      to: '/time-off/approvals',
      icon: Inbox,
      count: pending ? { value: pending, label: `${pending} waiting` } : undefined,
    });
  }

  return (
    <div className={styles['time-off-layout']}>
      <PageHeader
        title="Time off"
        description={timeOffDescription(reviewer)}
        actions={
          <ButtonLink to={requestTimeOffHref(searchParams)} variant="primary" icon={Plus}>
            Request time off
          </ButtonLink>
        }
      />
      <Tabs label="Time off views" items={tabs} />
      <Outlet />
    </div>
  );
}
