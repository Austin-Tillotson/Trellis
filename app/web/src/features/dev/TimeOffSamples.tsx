// Sandbox samples for the date, choice and meter components and the time off labels, with
// working state so they can be tried out.
import { useState } from 'react';
import { AbsencePill } from '../../components/time-off/AbsencePill';
import { LeaveTypeLabel } from '../../components/time-off/LeaveTypeLabel';
import {
  LEAVE_TYPES,
  LEAVE_TYPE_INFO,
  type LeaveTypeName,
} from '../../components/time-off/leaveTypes';
import { RequestStatusPill } from '../../components/time-off/RequestStatusPill';
import { Checkbox } from '../../components/ui/Checkbox';
import { DateField } from '../../components/ui/DateField';
import { Meter } from '../../components/ui/Meter';
import { RadioCards } from '../../components/ui/RadioCards';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { addDays, companyToday, formatDateRange, formatDays } from '../../lib/dates';
import styles from './UiSandbox.module.css';

const LEFT: Record<LeaveTypeName, number> = { VACATION: 12.5, SICK: 6, PERSONAL: 2 };
const ALLOWANCE: Record<LeaveTypeName, number> = { VACATION: 20, SICK: 8, PERSONAL: 4 };
const WHEN = [
  { value: 'UPCOMING', label: 'Upcoming' },
  { value: 'PAST', label: 'Past' },
  { value: 'ALL', label: 'All' },
] as const;

export function TimeOffSamples() {
  const today = companyToday();
  const [type, setType] = useState<LeaveTypeName | null>('VACATION');
  const [from, setFrom] = useState(addDays(today, 7));
  const [to, setTo] = useState(addDays(today, 3));
  const [halfDay, setHalfDay] = useState(false);
  const [when, setWhen] = useState<(typeof WHEN)[number]['value']>('UPCOMING');

  return (
    <div className={styles['sandbox__samples']}>
      <RadioCards
        legend="Type"
        options={LEAVE_TYPES.map((value) => ({
          value,
          label: LEAVE_TYPE_INFO[value].name,
          description: `${formatDays(LEFT[value])} left`,
        }))}
        value={type}
        onChange={setType}
      />
      <RadioCards
        legend="Role (locked)"
        options={[
          { value: 'EMPLOYEE', label: 'Employee', description: 'Directory and time off.' },
          { value: 'ADMIN', label: 'Admin', description: 'Manage people.' },
        ]}
        value="ADMIN"
        onChange={() => undefined}
        hint="You can't change your own role."
        disabled
      />
      <div className={styles['sandbox__grid']}>
        <DateField label="From" value={from} onChange={setFrom} min={today} hint="Today or later" />
        <DateField
          label="To"
          value={to}
          onChange={setTo}
          min={today}
          error={to < from ? "The end date can't be before the start date." : undefined}
        />
      </div>
      <div className={styles['sandbox__row']}>
        <Checkbox
          label="Half day on the first or last day"
          hint="Choose which half after picking the dates."
          checked={halfDay}
          onChange={setHalfDay}
        />
        <Checkbox label="Disabled" checked disabled onChange={() => undefined} />
      </div>
      <div className={styles['sandbox__row']}>
        <SegmentedControl label="Which requests" options={WHEN} value={when} onChange={setWhen} />
        <span className={styles['sandbox__text']}>Showing: {when.toLowerCase()}</span>
      </div>
      <div className={styles['sandbox__grid']}>
        {LEAVE_TYPES.map((value) => (
          <div key={value} className={styles['sandbox__stack']}>
            <LeaveTypeLabel type={value} />
            <Meter
              value={LEFT[value]}
              max={ALLOWANCE[value]}
              tone={LEAVE_TYPE_INFO[value].tone}
              label={`${LEFT[value]} of ${ALLOWANCE[value]} days left`}
            />
          </div>
        ))}
      </div>
      <div className={styles['sandbox__row']}>
        {LEAVE_TYPES.map((value) => (
          <LeaveTypeLabel key={value} type={value} variant="pill" />
        ))}
        <RequestStatusPill status="PENDING" approverName="Jordan" />
        <RequestStatusPill status="APPROVED" />
        <RequestStatusPill status="DENIED" />
        <RequestStatusPill status="CANCELLED" />
      </div>
      <div className={styles['sandbox__row']}>
        <AbsencePill absence={{ startDate: today, endDate: today }} today={today} />
        <AbsencePill
          absence={{ startDate: addDays(today, -2), endDate: addDays(today, 3) }}
          today={today}
        />
        <AbsencePill
          absence={{ startDate: addDays(today, -1), endDate: addDays(today, 14) }}
          today={today}
        />
        <AbsencePill absence={{ startDate: addDays(today, -3), endDate: today }} today={today} />
        <span className={styles['sandbox__text']}>
          {formatDateRange(addDays(today, 7), addDays(today, 11), today)} ·{' '}
          {formatDateRange('2026-12-22', '2027-01-02', today)}
        </span>
      </div>
    </div>
  );
}
