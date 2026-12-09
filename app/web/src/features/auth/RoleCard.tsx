import { classNames } from '../../lib/classNames';
import type { DemoPerson } from './demoPeople';
import { Icon } from './icons';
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
      <span
        className={styles['role-card__avatar']}
        style={{ backgroundColor: person.avatarColor }}
        aria-hidden="true"
      >
        {initials(person.name)}
      </span>
      <span className={styles['role-card__body']}>
        <span className={styles['role-card__name']}>{person.name}</span>
        <span className={styles['role-card__detail']}>{person.detail}</span>
        <span className={styles['role-card__summary']}>{person.summary}</span>
      </span>
      <span className={styles['role-card__side']}>
        <span
          className={classNames(
            styles['role-card__pill'],
            styles[`role-card__pill--${person.pillTone}`],
          )}
        >
          {person.roleLabel}
        </span>
        {loading ? (
          <span className={styles['role-card__spinner']} />
        ) : (
          <Icon name="arrow" className={styles['role-card__arrow']} />
        )}
      </span>
    </button>
  );
}
