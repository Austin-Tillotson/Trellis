import { useQuery } from '@apollo/client/react';
import { LeaveTypeLabel } from '../../components/time-off/LeaveTypeLabel';
import { RequestStatusPill } from '../../components/time-off/RequestStatusPill';
import { Avatar } from '../../components/ui/Avatar';
import { Card } from '../../components/ui/Card';
import { DataTableScroll } from '../../components/ui/DataTableScroll';
import table from '../../components/ui/DataTable.module.css';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { classNames } from '../../lib/classNames';
import { companyToday, formatDateRange } from '../../lib/dates';
import { companyDayText } from './approvalFormat';
import { RecentDecisionsQuery } from './queries';
import styles from './RecentDecisions.module.css';

const SKELETON_ROWS = 3;
const COLUMNS = ['Person', 'Dates', 'Type', 'Decision', 'When'] as const;

/**
 * The viewer's latest decisions (the API's default of 10), newest first: who, the dates, the
 * type, approved or denied, and the day it was decided. Below 640px each row is drawn as a
 * stacked item, like My requests.
 */
export function RecentDecisions() {
  const today = companyToday();
  const { data, error, loading, refetch } = useQuery(RecentDecisionsQuery, {
    notifyOnNetworkStatusChange: true,
  });
  const decisions = data?.recentDecisions;

  let body;
  if (error && !decisions) {
    body = (
      <ErrorState
        title="Couldn't load your recent decisions"
        onRetry={() => void refetch().catch(() => undefined)}
        retrying={loading}
      />
    );
  } else if (decisions && decisions.length === 0) {
    body = <p className={styles['recent-decisions__empty']}>No decisions yet.</p>;
  } else {
    body = (
      <DataTableScroll label="Recently decided">
        <table className={classNames(table['data-table'], styles['recent-decisions__table'])}>
          <caption className="visually-hidden">Recently decided</caption>
          <thead>
            <tr>
              {COLUMNS.map((column) => (
                <th key={column} scope="col" className={table['data-table__head']}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody aria-busy={!decisions}>
            {decisions
              ? decisions.map((decision) => (
                  <tr
                    key={decision.id}
                    className={classNames(
                      table['data-table__row'],
                      styles['recent-decisions__row'],
                    )}
                  >
                    <th
                      scope="row"
                      className={classNames(
                        table['data-table__cell'],
                        styles['recent-decisions__person'],
                      )}
                    >
                      <span className={styles['recent-decisions__person-inner']}>
                        <Avatar
                          initials={decision.employee.initials}
                          color={decision.employee.avatarColor}
                          size="xs"
                        />
                        {decision.employee.displayName}
                      </span>
                    </th>
                    <td
                      className={classNames(
                        table['data-table__cell'],
                        styles['recent-decisions__dates'],
                      )}
                    >
                      {formatDateRange(decision.startDate, decision.endDate, today)}
                    </td>
                    <td
                      className={classNames(
                        table['data-table__cell'],
                        styles['recent-decisions__type'],
                      )}
                    >
                      <LeaveTypeLabel type={decision.type} variant="pill" />
                    </td>
                    <td
                      className={classNames(
                        table['data-table__cell'],
                        styles['recent-decisions__decision'],
                      )}
                    >
                      <RequestStatusPill status={decision.status} />
                    </td>
                    <td
                      className={classNames(
                        table['data-table__cell'],
                        styles['recent-decisions__when'],
                      )}
                    >
                      {decision.decidedAt ? companyDayText(decision.decidedAt, today) : '—'}
                    </td>
                  </tr>
                ))
              : Array.from({ length: SKELETON_ROWS }, (_, index) => (
                  <tr key={index} className={table['data-table__row']}>
                    {COLUMNS.map((column) => (
                      <td key={column} className={table['data-table__cell']}>
                        <Skeleton width={column === 'Person' ? 120 : 64} />
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </DataTableScroll>
    );
  }

  return (
    <Card title="Recently decided" flush>
      {body}
    </Card>
  );
}
