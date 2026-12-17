import { skipToken, useQuery } from '@apollo/client/react';
import { Inbox, Plus, User } from 'lucide-react';
import { useState } from 'react';
import { Outlet, useSearchParams } from 'react-router';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { PageHeader } from '../../components/ui/PageHeader';
import { Tabs } from '../../components/ui/Tabs';
import type { TabItem } from '../../components/ui/activeTab';
import { isVisibleTo } from '../viewer/roles';
import { useViewer } from '../viewer/useViewer';
import { PendingApprovalCountQuery } from './queries';
import { RequestTimeOffDialog } from './RequestTimeOffDialog';
import { sentAnnouncement } from './requestSummary';
import { REVIEWER_ROLES, requestTimeOffHref, timeOffDescription } from './timeOffFormat';
import styles from './TimeOffLayout.module.css';

/**
 * The Time off page around its tabs: the header ("Time off" and Request time off), then My time
 * off, plus Approvals with its count for managers and admins, and the open tab's view.
 *
 * The request dialog opens over any tab when the URL has `?request=new` (the header button, or a
 * link from elsewhere), and closing it removes the parameter.
 */
export function TimeOffLayout() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requesting = searchParams.get('request') === 'new';
  const [announcement, setAnnouncement] = useState('');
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
      <RequestTimeOffDialog
        open={requesting}
        onClose={() =>
          setSearchParams(
            (current) => {
              const params = new URLSearchParams(current);
              params.delete('request');
              return params;
            },
            { replace: true, preventScrollReset: true },
          )
        }
        onSent={(approver) => setAnnouncement(sentAnnouncement(approver))}
      />
      <p role="status" className="visually-hidden">
        {announcement}
      </p>
    </div>
  );
}
