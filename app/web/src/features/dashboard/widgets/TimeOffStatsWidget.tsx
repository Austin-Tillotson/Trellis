import { useQuery } from '@apollo/client/react';
import { CalendarDays, CalendarPlus, Clock } from 'lucide-react';
import { useId } from 'react';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Meter } from '../../../components/ui/Meter';
import { companyToday, formatDateRange, formatDays } from '../../../lib/dates';
import { MyLeaveBalancesQuery, MyLeaveRequestsQuery } from '../../time-off/queries';
import { StatTile, StatTileSkeleton } from './StatTile';
import styles from './TimeOffStatsWidget.module.css';

/** The Time off page, and the same page with the request dialog open. */
const TIME_OFF_PATH = '/time-off';
const REQUEST_PATH = '/time-off?request=new';

/**
 * The dashboard's time off tiles, in the stats row: Vacation left (with a meter), Pending
 * requests (with the next one's dates) and Request time off. The first two open the Time off
 * page, the third opens it with the request dialog.
 *
 * Reads the same queries, with the same variables, as the Time off page, so the numbers always
 * match it; `cache-and-network` shows what's cached at once and then checks for changes made
 * since (a request sent or decided on the Time off page).
 */
export function TimeOffStatsWidget() {
  const headingId = useId();
  const balances = useQuery(MyLeaveBalancesQuery, { fetchPolicy: 'cache-and-network' });
  const requests = useQuery(MyLeaveRequestsQuery, {
    variables: { when: 'UPCOMING' },
    fetchPolicy: 'cache-and-network',
  });
  const loaded = balances.data && requests.data;
  const failed = (balances.error && !balances.data) || (requests.error && !requests.data);

  let content;
  if (failed) {
    content = (
      <div className={styles['time-off-stats__error']}>
        <ErrorState
          title="Couldn't load your time off"
          onRetry={() => {
            // Only what failed: the other may still be loading, or already loaded.
            if (balances.error) void balances.refetch().catch(() => undefined);
            if (requests.error) void requests.refetch().catch(() => undefined);
          }}
          // Busy only while a failed query is retried: the other one still loading for the first
          // time mustn't disable Retry.
          retrying={
            (Boolean(balances.error) && balances.loading) ||
            (Boolean(requests.error) && requests.loading)
          }
        />
      </div>
    );
  } else if (!loaded) {
    content = (
      <>
        <StatTileSkeleton />
        <StatTileSkeleton />
        <StatTileSkeleton />
      </>
    );
  } else {
    const vacation = balances.data.myLeaveBalances.find((balance) => balance.type === 'VACATION');
    // Upcoming requests come soonest first, so the first pending one is the next.
    const pending = requests.data.myLeaveRequests.filter((r) => r.status === 'PENDING');
    const next = pending[0];
    const today = companyToday();
    content = (
      <>
        <StatTile
          to={TIME_OFF_PATH}
          icon={CalendarDays}
          label="Vacation left"
          value={
            vacation ? (
              <>
                {vacation.remaining} <small>of {formatDays(vacation.allowance)}</small>
              </>
            ) : (
              '—'
            )
          }
        >
          {vacation ? (
            <Meter
              value={vacation.remaining}
              max={vacation.allowance}
              label={`${vacation.remaining} of ${formatDays(vacation.allowance)} left`}
            />
          ) : (
            'No vacation allowance this year'
          )}
        </StatTile>
        <StatTile to={TIME_OFF_PATH} icon={Clock} label="Pending requests" value={pending.length}>
          {next ? `Next: ${formatDateRange(next.startDate, next.endDate, today)}` : 'None'}
        </StatTile>
        <StatTile to={REQUEST_PATH} icon={CalendarPlus} label="Request time off" highlight>
          Vacation, sick or personal
        </StatTile>
      </>
    );
  }

  return (
    <section
      aria-labelledby={headingId}
      aria-busy={!loaded && !failed ? true : undefined}
      className={styles['time-off-stats']}
    >
      <h2 id={headingId} className="visually-hidden">
        Time off
      </h2>
      {content}
    </section>
  );
}
