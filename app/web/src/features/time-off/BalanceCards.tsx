import { useQuery } from '@apollo/client/react';
import { useId } from 'react';
import { LeaveTypeLabel } from '../../components/time-off/LeaveTypeLabel';
import { LEAVE_TYPE_INFO, LEAVE_TYPES } from '../../components/time-off/leaveTypes';
import { ErrorState } from '../../components/ui/ErrorState';
import { Meter } from '../../components/ui/Meter';
import { Skeleton } from '../../components/ui/Skeleton';
import { formatDays } from '../../lib/dates';
import styles from './BalanceCards.module.css';
import { MyLeaveBalancesQuery } from './queries';

/**
 * This year's balances, one card per leave type: what's left of the allowance as a big number
 * and a meter, then what's used and pending. Every balance resets on January 1.
 */
export function BalanceCards() {
  const headingId = useId();
  const { data, error, loading, refetch } = useQuery(MyLeaveBalancesQuery, {
    notifyOnNetworkStatusChange: true,
  });
  const balances = data?.myLeaveBalances;

  return (
    <section aria-labelledby={headingId} className={styles['balance-cards']}>
      <h2 id={headingId} className="visually-hidden">
        Balances
      </h2>
      {error && !balances ? (
        <div className={styles['balance-cards__error']}>
          <ErrorState
            title="Couldn't load your balances"
            onRetry={() => void refetch().catch(() => undefined)}
            retrying={loading}
          />
        </div>
      ) : (
        <ul className={styles['balance-cards__list']}>
          {balances
            ? balances.map((balance) => (
                <li key={balance.type} className={styles['balance-cards__card']}>
                  <div className={styles['balance-cards__top']}>
                    <h3 className={styles['balance-cards__type']}>
                      <LeaveTypeLabel type={balance.type} />
                    </h3>
                    <span>Resets Jan 1</span>
                  </div>
                  <p className={styles['balance-cards__left']}>
                    <span className={styles['balance-cards__number']}>{balance.remaining}</span> of{' '}
                    {formatDays(balance.allowance)} left
                  </p>
                  <Meter
                    value={balance.remaining}
                    max={balance.allowance}
                    tone={LEAVE_TYPE_INFO[balance.type].tone}
                    label={`${balance.remaining} of ${formatDays(balance.allowance)} left`}
                  />
                  <p className={styles['balance-cards__foot']}>
                    <span>{balance.used} used</span>
                    <span>{balance.pending} pending</span>
                  </p>
                </li>
              ))
            : LEAVE_TYPES.map((type) => (
                <li key={type} className={styles['balance-cards__card']} aria-hidden="true">
                  <Skeleton width={90} height={14} />
                  <Skeleton width={140} height={26} className={styles['balance-cards__skeleton']} />
                  <Skeleton height={6} />
                  <Skeleton width={120} height={12} className={styles['balance-cards__skeleton']} />
                </li>
              ))}
        </ul>
      )}
    </section>
  );
}
