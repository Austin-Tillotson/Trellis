import { Pill } from '../ui/Pill';
import { classNames } from '../../lib/classNames';
import { LEAVE_TYPE_INFO, type LeaveTypeName } from './leaveTypes';
import styles from './LeaveTypeLabel.module.css';

type LeaveTypeLabelProps = {
  type: LeaveTypeName;
  /** `dot`: the name after a small dot in the type's colour (balance cards). `pill`: a coloured pill (tables). */
  variant?: 'dot' | 'pill';
  className?: string;
};

/** A leave type's name in its colour: vacation in the accent, sick in red, personal in green. */
export function LeaveTypeLabel({ type, variant = 'dot', className }: LeaveTypeLabelProps) {
  const { name, tone } = LEAVE_TYPE_INFO[type];
  if (variant === 'pill') {
    return (
      <Pill tone={tone} className={className}>
        {name}
      </Pill>
    );
  }
  return (
    <span className={classNames(styles['leave-type-label'], className)}>
      <span
        className={classNames(
          styles['leave-type-label__dot'],
          styles[`leave-type-label__dot--${tone}`],
        )}
        aria-hidden="true"
      />
      {name}
    </span>
  );
}
