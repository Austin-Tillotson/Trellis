import { useQuery } from '@apollo/client/react';
import { useId } from 'react';
import { Link } from 'react-router';
import { PersonSummary } from '../../../components/employee/PersonSummary';
import { Card } from '../../../components/ui/Card';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Skeleton } from '../../../components/ui/Skeleton';
import { summariseTeam } from './myTeam';
import styles from './MyTeamWidget.module.css';
import { MyTeamQuery } from './queries';

/** A profile's URL on the Employees page. */
const profilePath = (employeeId: string) => `/employees/${employeeId}`;
/** The org chart with someone selected, their team open beneath them. */
const orgChartPath = (employeeId: string) => `/employees/org/${employeeId}`;

/**
 * The dashboard's My team card: who you report to, and your team (your direct reports if you
 * manage people, otherwise your teammates), up to five and then "+N more". "View team" opens the
 * org chart on the team's manager (you if you manage people, otherwise your manager), with the
 * whole team open beneath them; "+N more" opens that manager's profile, which lists the team.
 */
export function MyTeamWidget() {
  const { data, loading, error, refetch } = useQuery(MyTeamQuery);
  const managerHeadingId = useId();
  const teamHeadingId = useId();
  const me = data?.me;
  const summary = me ? summariseTeam(me) : null;

  return (
    <Card
      title="My team"
      actions={
        summary?.teamOwnerId && (
          <Link to={orgChartPath(summary.teamOwnerId)} className={styles['my-team__view']}>
            View team
          </Link>
        )
      }
    >
      {error && !data ? (
        <ErrorState
          title="Couldn't load your team"
          onRetry={() => void refetch().catch(() => undefined)}
          retrying={loading}
        />
      ) : !summary ? (
        <TeamSkeleton />
      ) : (
        <div className={styles['my-team']}>
          {summary.manager && (
            <section className={styles['my-team__section']} aria-labelledby={managerHeadingId}>
              <h3 id={managerHeadingId} className={styles['my-team__heading']}>
                Reports to
              </h3>
              <PersonSummary
                person={summary.manager}
                to={profilePath(summary.manager.id)}
                size="sm"
              />
            </section>
          )}
          <section className={styles['my-team__section']} aria-labelledby={teamHeadingId}>
            <h3 id={teamHeadingId} className={styles['my-team__heading']}>
              Your team
            </h3>
            {summary.team.length === 0 ? (
              <p className={styles['my-team__empty']}>No teammates yet.</p>
            ) : (
              <ul className={styles['my-team__list']}>
                {summary.shown.map((person) => (
                  <li key={person.id}>
                    <PersonSummary person={person} to={profilePath(person.id)} size="sm" />
                  </li>
                ))}
              </ul>
            )}
            {summary.more > 0 && summary.teamOwnerId && (
              <Link
                to={profilePath(summary.teamOwnerId)}
                className={styles['my-team__more']}
                aria-label={`+${summary.more} more on your team`}
              >
                +{summary.more} more
              </Link>
            )}
          </section>
        </div>
      )}
    </Card>
  );
}

/** Placeholder rows in the card's shape while the team loads. */
function TeamSkeleton() {
  return (
    <div className={styles['my-team']} aria-hidden="true">
      {[0, 1, 2].map((row) => (
        <span key={row} className={styles['my-team__skeleton-row']}>
          <Skeleton shape="circle" width={28} />
          <span className={styles['my-team__skeleton-text']}>
            <Skeleton width={110} height={12} />
            <Skeleton width={150} height={10} />
          </span>
        </span>
      ))}
    </div>
  );
}
