import { classNames } from '../../lib/classNames';
import styles from './Avatar.module.css';

type AvatarProps = {
  /** Two letters, e.g. from the API's `Employee.initials`. */
  initials: string;
  /** Background colour, from the employee's data (`Employee.avatarColor`). */
  color: string;
  /** xs 22px, sm 28px, md 32px (default), lg 40px, xl 64px. */
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
};

/**
 * A round initials avatar. Decorative: the person's name should be shown next to it, so it's
 * hidden from screen readers.
 */
export function Avatar({ initials, color, size = 'md', className }: AvatarProps) {
  return (
    <span
      className={classNames(styles['avatar'], styles[`avatar--${size}`], className)}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}
