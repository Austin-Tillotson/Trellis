import { Pill } from '../ui/Pill';
import { absenceLabel, companyToday } from '../../lib/dates';

type AbsencePillProps = {
  /** An absence covering today, e.g. `Employee.currentAbsence`. */
  absence: { startDate: string; endDate: string };
  /** Today's company date; defaults to now. */
  today?: string;
  className?: string;
};

/** "Out today", "Out until Fri" or "Back Mon", as a warning-toned pill. Never the leave type. */
export function AbsencePill({ absence, today = companyToday(), className }: AbsencePillProps) {
  return (
    <Pill tone="warning" className={className}>
      {absenceLabel(absence, today)}
    </Pill>
  );
}
