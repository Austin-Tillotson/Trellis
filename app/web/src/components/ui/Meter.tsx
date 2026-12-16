import { classNames } from '../../lib/classNames';
import styles from './Meter.module.css';

export type MeterTone = 'accent' | 'success' | 'warning' | 'danger';

type MeterProps = {
  /** How much there is, e.g. days left. Clamped to 0…max for the bar. */
  value: number;
  /** The whole, e.g. the year's allowance. 0 draws an empty bar. */
  max: number;
  /** What the bar says in words, read by screen readers: "12.5 of 20 days left". */
  label: string;
  tone?: MeterTone;
  className?: string;
};

/**
 * A thin bar showing how much of something is left. It's an ARIA meter (`role="meter"`) with
 * the numbers and `label` as its text, since the bar alone means nothing to a screen reader.
 */
export function Meter({ value, max, label, tone = 'accent', className }: MeterProps) {
  const share = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(Math.max(value, 0), max)}
      aria-valuetext={label}
      className={classNames(styles['meter'], className)}
    >
      <span
        className={classNames(styles['meter__fill'], styles[`meter__fill--${tone}`])}
        style={{ width: `${share * 100}%` }}
      />
    </div>
  );
}
