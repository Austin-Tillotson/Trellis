import { useQuery } from '@apollo/client/react';
import { CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { PersonSummary } from '../../../components/employee/PersonSummary';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Pill } from '../../../components/ui/Pill';
import { SegmentedControl, type SegmentedOption } from '../../../components/ui/SegmentedControl';
import { Skeleton } from '../../../components/ui/Skeleton';
import type { AbsenceScope } from '../../../gql/graphql';
import { WhosOutQuery } from './queries';
import { whosOutRows, whosOutWeek } from './whosOut';
import styles from './WhosOutWidget.module.css';

type Scope = Extract<AbsenceScope, 'MY_TEAM' | 'COMPANY'>;

const SCOPES: readonly SegmentedOption<Scope>[] = [
  { value: 'MY_TEAM', label: 'My team' },
  { value: 'COMPANY', label: 'Everyone' },
];

/** Rows shown before "+N more". */
const MAX_ROWS = 8;

/**
 * The dashboard's Who's out card: who has approved leave Monday to Friday of this week (from
 * Friday afternoon, next week), one row per person with the days they're out ("Mon – Wed",
 * "All week"), never the leave type. My team or Everyone: My team by default, falling back to
 * Everyone when the team has nobody out, until the visitor picks one. At most 8 rows, then
 * "+N more".
 */
export function WhosOutWidget() {
  // Worked out once, so the week doesn't change under the visitor while the card is open.
  const [week] = useState(() => whosOutWeek());
  const [picked, setPicked] = useState<Scope | null>(null);
  const range = { from: week.monday, to: week.friday };

  const team = useQuery(WhosOutQuery, {
    variables: { ...range, scope: 'MY_TEAM' },
    fetchPolicy: 'cache-and-network',
  });
  const teamEmpty = team.data?.whosOut.length === 0;
  const scope: Scope = picked ?? (teamEmpty ? 'COMPANY' : 'MY_TEAM');
  const everyone = useQuery(WhosOutQuery, {
    variables: { ...range, scope: 'COMPANY' },
    fetchPolicy: 'cache-and-network',
    skip: scope !== 'COMPANY',
  });
  const { data, error, loading, refetch } = scope === 'COMPANY' ? everyone : team;
  const rows = data ? whosOutRows(data.whosOut, week) : undefined;
  const when = week.next ? 'next week' : 'this week';

  let content;
  if (error && !data) {
    content = (
      <ErrorState
        title="Couldn't load who's out"
        onRetry={() => void refetch().catch(() => undefined)}
        retrying={loading}
      />
    );
  } else if (!rows) {
    content = <WhosOutSkeleton />;
  } else if (rows.length === 0) {
    content = <EmptyState icon={CircleCheck} title={`Everyone's in ${when}`} />;
  } else {
    const more = rows.length - MAX_ROWS;
    content = (
      <>
        <ul className={styles['whos-out__list']}>
          {rows.slice(0, MAX_ROWS).map(({ person, days }) => (
            <li key={person.id} className={styles['whos-out__row']}>
              <PersonSummary person={person} to={`/employees/${person.id}`} size="sm" />
              <Pill tone="warning">{days}</Pill>
            </li>
          ))}
        </ul>
        {more > 0 && <p className={styles['whos-out__more']}>+{more} more</p>}
      </>
    );
  }

  return (
    <Card
      title={`Who's out ${when}`}
      actions={
        <SegmentedControl label="Whose leave" options={SCOPES} value={scope} onChange={setPicked} />
      }
    >
      <div aria-busy={!rows && !(error && !data) ? true : undefined}>{content}</div>
    </Card>
  );
}

/** Placeholder rows in the card's shape while the week loads. */
function WhosOutSkeleton() {
  return (
    <div className={styles['whos-out__list']} aria-hidden="true">
      {[0, 1, 2].map((row) => (
        <span key={row} className={styles['whos-out__row']}>
          <span className={styles['whos-out__skeleton-person']}>
            <Skeleton shape="circle" width={28} />
            <Skeleton width={120} height={12} />
          </span>
          <Skeleton width={64} height={18} />
        </span>
      ))}
    </div>
  );
}
