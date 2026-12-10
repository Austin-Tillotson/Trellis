import { classNames } from '../../lib/classNames';
import styles from './Spinner.module.css';

type SpinnerProps = {
  /** Diameter in pixels. */
  size?: number;
  /**
   * What's loading, announced to screen readers ("Loading people"). Leave it out when the
   * surrounding element already says so, for example a button with `aria-busy`.
   */
  label?: string;
  className?: string;
};

/** A small spinning ring in the current text colour. */
export function Spinner({ size = 14, label, className }: SpinnerProps) {
  const ring = (
    <span
      className={classNames(styles['spinner'], className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  );
  if (!label) return ring;
  return (
    <span role="status">
      {ring}
      <span className="visually-hidden">{label}</span>
    </span>
  );
}
