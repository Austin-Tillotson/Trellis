import { useQuery } from '@apollo/client/react';
import { RefreshCw, Target, User, X } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { DepartmentLabel } from '../../../components/employee/DepartmentLabel';
import { AbsencePill } from '../../../components/time-off/AbsencePill';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { ButtonLink } from '../../../components/ui/ButtonLink';
import { IconButton } from '../../../components/ui/IconButton';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useFocusAfterRetry } from '../../../components/ui/useFocusAfterRetry';
import { classNames } from '../../../lib/classNames';
import { describeTeam } from './orgChartModel';
import styles from './OrgPersonCard.module.css';
import { OrgPersonQuery, type OrgChartPerson } from './queries';

type OrgPersonCardProps = {
  /** The selected person, from the chart's data, so the card shows at once. */
  person: OrgChartPerson;
  /** Their manager, from the chart's data; none for the CEO. */
  manager: OrgChartPerson | undefined;
  /**
   * `panel`: a card of its own over the canvas, with the name as its heading and a close button.
   * `drawer`: the body of a drawer, whose title (the name) and close button come from the drawer.
   */
  layout: 'panel' | 'drawer';
  /** Clears the selection. Shown as the close button in the `panel` layout. */
  onClose: () => void;
  /** Selects the manager in the chart. */
  onSelectManager: (id: string) => void;
  /** Opens the path to this person and their own team, and centres them. */
  onFocus: () => void;
  /** Today's company date, for the Status row ("Out until Fri"). */
  today: string;
};

/**
 * The selected person's summary: who they are, their department, status, location, manager and
 * team, with Full profile and Focus. Name, title, department, status and manager come from the
 * chart; location and team size load separately (`OrgPersonQuery`), with small placeholders meanwhile.
 */
export function OrgPersonCard({
  person,
  manager,
  layout,
  onClose,
  onSelectManager,
  onFocus,
  today,
}: OrgPersonCardProps) {
  const headingId = useId();
  const { data, error, refetch } = useQuery(OrgPersonQuery, { variables: { id: person.id } });
  // A failed retry shows up in `error` again, so its promise can be ignored. A successful one
  // removes Retry, and focus moves to the card's heading.
  const retryAndKeepFocus = useFocusAfterRetry(() => void refetch().catch(() => undefined));
  // Each person gets a card of their own (the parent keys it by ID), so `data` is always theirs.
  // `employee` is null if they left after the chart loaded: shown as "Unavailable", like an error.
  const details = data?.employee ?? undefined;
  const loading = !data && !error;

  /** A fact from `OrgPersonQuery`: a placeholder while loading, a dash if it can't be had. */
  function loaded(render: (value: NonNullable<typeof details>) => ReactNode): ReactNode {
    if (details) return render(details);
    if (loading) return <Skeleton width={96} />;
    return <span className={styles['org-person-card__muted']}>Unavailable</span>;
  }

  const panel = layout === 'panel';
  const content = (
    <>
      <div className={styles['org-person-card__header']}>
        <Avatar initials={person.initials} color={person.avatarColor} size="lg" />
        <div className={styles['org-person-card__who']}>
          {panel && (
            <h2 id={headingId} className={styles['org-person-card__name']}>
              {person.displayName}
            </h2>
          )}
          <p className={styles['org-person-card__title']}>{person.jobTitle}</p>
        </div>
        {panel && <IconButton icon={X} label="Close" variant="ghost" size="sm" onClick={onClose} />}
      </div>
      <dl className={styles['org-person-card__facts']} aria-busy={loading || undefined}>
        <dt>Department</dt>
        <dd>
          <DepartmentLabel name={person.department.name} color={person.department.color} />
        </dd>
        <dt>Status</dt>
        <dd>
          {person.currentAbsence ? (
            <AbsencePill absence={person.currentAbsence} today={today} />
          ) : (
            'Available'
          )}
        </dd>
        <dt>Location</dt>
        <dd>{loaded((d) => d.location)}</dd>
        {manager && (
          <>
            <dt>Manager</dt>
            <dd>
              <button
                type="button"
                className={styles['org-person-card__manager']}
                onClick={() => onSelectManager(manager.id)}
              >
                {manager.displayName}
              </button>
            </dd>
          </>
        )}
        <dt>Team</dt>
        <dd>{loaded((d) => describeTeam(d.teamSize, d.directReportCount))}</dd>
      </dl>
      {error && !data && (
        <div role="alert" className={styles['org-person-card__problem']}>
          Couldn’t load all details.
          <Button size="sm" variant="ghost" icon={RefreshCw} onClick={retryAndKeepFocus}>
            Retry
          </Button>
        </div>
      )}
      <div className={styles['org-person-card__actions']}>
        <ButtonLink to={`/employees/${person.id}`} icon={User} size="sm">
          Full profile
        </ButtonLink>
        <Button icon={Target} size="sm" onClick={onFocus}>
          Focus
        </Button>
      </div>
    </>
  );

  if (!panel) return <div className={styles['org-person-card']}>{content}</div>;
  return (
    <section
      className={classNames(styles['org-person-card'], styles['org-person-card--panel'])}
      aria-labelledby={headingId}
    >
      {content}
    </section>
  );
}
