import {
  Clock,
  Mail,
  MapPin,
  Network,
  Pencil,
  Phone,
  UserCog,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useId, type ReactNode, type Ref } from 'react';
import { Link } from 'react-router';
import { PersonSummary } from '../../components/employee/PersonSummary';
import { AbsencePill } from '../../components/time-off/AbsencePill';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { Icon } from '../../components/ui/Icon';
import { Tag } from '../../components/ui/Tag';
import type { ProfileFieldsFragment } from '../../gql/graphql';
import { companyToday, formatDateRange, isWithinDays } from '../../lib/dates';
import { formatJoined, telHref } from './profileFormat';
import styles from './ProfileDetails.module.css';

type ProfileDetailsProps = {
  profile: ProfileFieldsFragment;
  /** The URL of someone else's profile (their manager, their reports). */
  personHref: (employeeId: string) => string;
  /** Makes each skill a link, e.g. to the directory filtered by it. Static tags without. */
  skillHref?: (skillId: string) => string;
  /** Shows "In org chart", a link here: the chart with this person selected. */
  orgChartHref?: string;
  /** Shows a close button ("Close profile") that calls this. */
  onClose?: () => void;
  /** Shows "Edit profile" (on the viewer's own profile only) that calls this. */
  onEdit?: () => void;
  /** "Edit in Admin" goes here; given only when the viewer is an admin. */
  adminHref?: string;
  /** The name heading's ID, for an `aria-labelledby` around this. */
  headingId?: string;
  /** The name heading, e.g. to move focus to it when another person is shown. */
  headingRef?: Ref<HTMLHeadingElement>;
  /** Today's company date, for the out status; defaults to now. */
  today?: string;
};

/** How far ahead an upcoming absence is mentioned ("Away Dec 22 – Jan 2"). */
const UPCOMING_ABSENCE_DAYS = 14;

/**
 * One employee's profile, top to bottom: name and title, actions, contact facts, their reporting
 * line (everyone above them, from the CEO down), about, skills, manager and direct reports. Only
 * presentation: the data, links and actions come in as props, so it can be shown in the
 * directory's panel, a drawer or (later) an org chart popover.
 */
export function ProfileDetails({
  profile,
  personHref,
  skillHref,
  orgChartHref,
  onClose,
  onEdit,
  adminHref,
  headingId,
  headingRef,
  today = companyToday(),
}: ProfileDetailsProps) {
  const reports = profile.directReports;
  const { currentAbsence, nextAbsence } = profile;
  const upcoming =
    nextAbsence && isWithinDays(nextAbsence.startDate, UPCOMING_ABSENCE_DAYS, today)
      ? nextAbsence
      : null;
  // The API gives the chain nearest first; the reporting line reads from the CEO down.
  const reportingLine = [...profile.reportingChain].reverse();
  return (
    <div className={styles['profile-details']}>
      {/* A <div>, not <header>: in the drawer it would be read as a second page banner. */}
      <div className={styles['profile-details__top']}>
        {onClose && (
          <Button
            variant="ghost"
            size="sm"
            icon={X}
            aria-label="Close profile"
            onClick={onClose}
            className={styles['profile-details__close']}
          />
        )}
        <Avatar
          initials={profile.initials}
          color={profile.avatarColor}
          size="xl"
          className={styles['profile-details__avatar']}
        />
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className={styles['profile-details__name']}
        >
          {profile.displayName}
        </h2>
        <p className={styles['profile-details__title']}>
          {profile.jobTitle}
          {profile.pronouns && (
            <>
              {' · '}
              <span className={styles['profile-details__pronouns']}>{profile.pronouns}</span>
            </>
          )}
        </p>
        {currentAbsence && (
          <AbsencePill
            absence={currentAbsence}
            today={today}
            className={styles['profile-details__status']}
          />
        )}
        {upcoming && (
          <p className={styles['profile-details__away']}>
            Away {formatDateRange(upcoming.startDate, upcoming.endDate, today)}
          </p>
        )}
      </div>

      <div className={styles['profile-details__actions']}>
        <ButtonLink href={`mailto:${profile.email}`} icon={Mail}>
          Email
        </ButtonLink>
        {orgChartHref && (
          <ButtonLink to={orgChartHref} icon={Network}>
            In org chart
          </ButtonLink>
        )}
        {profile.isViewer && onEdit && (
          <Button icon={Pencil} onClick={onEdit}>
            Edit profile
          </Button>
        )}
        {adminHref && (
          <ButtonLink to={adminHref} variant="ghost" icon={UserCog}>
            Edit in Admin
          </ButtonLink>
        )}
      </div>

      <dl className={styles['profile-details__facts']}>
        <Fact icon={Mail} label="Email">
          <strong className={styles['profile-details__strong']}>{profile.email}</strong>
        </Fact>
        {profile.phone && (
          <Fact icon={Phone} label="Phone">
            <a href={telHref(profile.phone)} className={styles['profile-details__link']}>
              {profile.phone}
            </a>
          </Fact>
        )}
        <Fact icon={MapPin} label="Location">
          {profile.location}
        </Fact>
        <Fact icon={Clock} label="Start date">
          {formatJoined(profile.hireDate)}
        </Fact>
      </dl>

      {reportingLine.length > 0 && (
        <nav aria-label="Reporting line" className={styles['profile-details__line']}>
          <ol className={styles['profile-details__line-list']}>
            {reportingLine.map((person, index) => (
              <li key={person.id} className={styles['profile-details__line-item']}>
                {index > 0 && (
                  <span className={styles['profile-details__line-separator']} aria-hidden="true">
                    ›
                  </span>
                )}
                <Link to={personHref(person.id)} className={styles['profile-details__link']}>
                  {person.displayName}
                </Link>
              </li>
            ))}
          </ol>
        </nav>
      )}

      <Section title="About">
        {profile.bio ? (
          <p className={styles['profile-details__bio']}>{profile.bio}</p>
        ) : (
          <p className={styles['profile-details__muted']}>No bio yet.</p>
        )}
      </Section>

      <Section title="Skills">
        {profile.skills.length > 0 ? (
          <ul className={styles['profile-details__skills']}>
            {profile.skills.map((skill) => (
              <li key={skill.id}>
                {skillHref ? (
                  <Tag to={skillHref(skill.id)} linkLabel={`Show employees with ${skill.name}`}>
                    {skill.name}
                  </Tag>
                ) : (
                  <Tag>{skill.name}</Tag>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles['profile-details__muted']}>No skills yet.</p>
        )}
      </Section>

      {profile.manager && (
        <Section title="Reports to">
          <PersonSummary person={profile.manager} to={personHref(profile.manager.id)} size="sm" />
        </Section>
      )}

      {reports.length > 0 && (
        <Section title={`Direct reports · ${reports.length}`}>
          <ul className={styles['profile-details__people']}>
            {reports.map((report) => (
              <li key={report.id}>
                <PersonSummary person={report} to={personHref(report.id)} size="sm" />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

/** One contact fact: an icon and a label only screen readers hear, then the value. */
function Fact({ icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className={styles['profile-details__fact']}>
      <dt className={styles['profile-details__fact-label']}>
        <Icon icon={icon} />
        <span className="visually-hidden">{label}</span>
      </dt>
      <dd className={styles['profile-details__fact-value']}>{children}</dd>
    </div>
  );
}

/** A titled part of the profile, such as About or Skills. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className={styles['profile-details__section']} aria-labelledby={id}>
      <h3 id={id} className={styles['profile-details__section-title']}>
        {title}
      </h3>
      {children}
    </section>
  );
}
