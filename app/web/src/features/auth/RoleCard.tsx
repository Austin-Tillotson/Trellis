import { ArrowRight } from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Icon } from '../../components/ui/Icon';
import { Pill } from '../../components/ui/Pill';
import { Spinner } from '../../components/ui/Spinner';
import { classNames } from '../../lib/classNames';
import { ROLE_DISPLAY } from '../viewer/roles';
import type { DemoPerson } from './demoPeople';
import styles from './RoleCard.module.css';

type RoleCardProps = {
  person: DemoPerson;
  /** This card's sign-in is in progress. */
  loading: boolean;
  /** Another card's sign-in is in progress. */
  disabled: boolean;
  onSelect: () => void;
};

/** "Initials" for the avatar, e.g. "Jordan Reyes" → "JR". */
function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('');
}

/** One demo person on the login page: a button that signs in as them. */
export function RoleCard({ person, loading, disabled, onSelect }: RoleCardProps) {
  const roleDisplay = ROLE_DISPLAY[person.role];
  return (
    <button
      type="button"
      className={classNames(
        styles['role-card'],
        person.featured && styles['role-card--featured'],
        loading && styles['role-card--loading'],
      )}
      disabled={disabled}
      aria-busy={loading}
      onClick={onSelect}
    >
      {person.featured && <span className={styles['role-card__badge']}>Most to explore</span>}
      <Avatar initials={initials(person.name)} color={person.avatarColor} size="lg" />
      <span className={styles['role-card__body']}>
        <span className={styles['role-card__name']}>{person.name}</span>
        <span className={styles['role-card__detail']}>{person.detail}</span>
        <span className={styles['role-card__summary']}>{person.summary}</span>
      </span>
      <span className={styles['role-card__side']}>
        <Pill tone={roleDisplay.tone}>{roleDisplay.label}</Pill>
        {loading ? <Spinner /> : <Icon icon={ArrowRight} className={styles['role-card__arrow']} />}
      </span>
    </button>
  );
}
