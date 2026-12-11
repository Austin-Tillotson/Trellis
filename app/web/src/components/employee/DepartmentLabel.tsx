import { classNames } from '../../lib/classNames';
import styles from './DepartmentLabel.module.css';

type DepartmentLabelProps = {
  /** The department's name, e.g. "Engineering". */
  name: string;
  /** Its colour, from the API's `Department.color`. */
  color: string;
  className?: string;
};

/** A department's name after a small square in its colour. The square is decorative. */
export function DepartmentLabel({ name, color, className }: DepartmentLabelProps) {
  return (
    <span className={classNames(styles['department-label'], className)}>
      <span
        className={styles['department-label__swatch']}
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      {name}
    </span>
  );
}
