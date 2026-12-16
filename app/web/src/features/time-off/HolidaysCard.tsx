import { useQuery } from '@apollo/client/react';
import { CalendarX } from 'lucide-react';
import { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { addDays, companyToday } from '../../lib/dates';
import styles from './HolidaysCard.module.css';
import { HolidaysQuery } from './queries';
import { holidayParts } from './timeOffFormat';

/** How many upcoming holidays the card lists. */
export const UPCOMING_HOLIDAYS = 5;

type View = 'upcoming' | 'next-year';

/**
 * Company holidays: the next five from today, which may run into next year. The header's button
 * switches, within the card, to all of next year's holidays, and back.
 */
export function HolidaysCard() {
  const today = companyToday();
  const nextYear = Number(today.slice(0, 4)) + 1;
  const [view, setView] = useState<View>('upcoming');
  // Announced only after a switch, not on first load: the button keeps focus, so this is how a
  // screen reader learns the list changed.
  const [switched, setSwitched] = useState(false);
  const variables =
    view === 'upcoming'
      ? { from: today, to: addDays(today, 365) }
      : { from: `${nextYear}-01-01`, to: `${nextYear}-12-31` };
  const { data, error, loading, refetch } = useQuery(HolidaysQuery, {
    variables,
    notifyOnNetworkStatusChange: true,
  });
  const holidays =
    view === 'upcoming' ? data?.holidays.slice(0, UPCOMING_HOLIDAYS) : data?.holidays;
  const listTitle = view === 'upcoming' ? 'Upcoming' : String(nextYear);

  let body;
  if (error && !holidays) {
    body = (
      <ErrorState
        title="Couldn't load the holidays"
        onRetry={() => void refetch().catch(() => undefined)}
        retrying={loading}
      />
    );
  } else if (holidays && holidays.length === 0) {
    body = <EmptyState icon={CalendarX} title="No holidays to show" />;
  } else {
    body = (
      <ul className={styles['holidays__list']} aria-busy={!holidays} aria-label={listTitle}>
        {holidays
          ? holidays.map((holiday) => {
              const { month, day, weekday } = holidayParts(holiday.date);
              return (
                <li key={holiday.id} className={styles['holidays__item']}>
                  <time dateTime={holiday.date} className={styles['holidays__date']}>
                    <span className={styles['holidays__month']}>{month}</span>
                    <span className={styles['holidays__day']}>{day}</span>
                  </time>
                  <span className={styles['holidays__text']}>
                    <span className={styles['holidays__name']}>{holiday.name}</span>
                    <span className={styles['holidays__weekday']}>{weekday}</span>
                  </span>
                </li>
              );
            })
          : Array.from({ length: UPCOMING_HOLIDAYS }, (_, index) => (
              <li key={index} className={styles['holidays__item']} aria-hidden="true">
                <Skeleton width={40} height={38} />
                <span className={styles['holidays__text']}>
                  <Skeleton width={120} height={14} />
                  <Skeleton width={70} height={12} />
                </span>
              </li>
            ))}
      </ul>
    );
  }

  return (
    <Card
      title="Company holidays"
      flush
      actions={
        <button
          type="button"
          className={styles['holidays__switch']}
          // Names what it does; the visible "2027" or "Upcoming" is part of it (label in name).
          aria-label={view === 'upcoming' ? `Show ${nextYear} holidays` : 'Show upcoming holidays'}
          onClick={() => {
            setView(view === 'upcoming' ? 'next-year' : 'upcoming');
            setSwitched(true);
          }}
        >
          {view === 'upcoming' ? `${nextYear} →` : '← Upcoming'}
        </button>
      }
    >
      {body}
      <p role="status" className="visually-hidden">
        {switched && holidays ? `${listTitle} holidays` : ''}
      </p>
    </Card>
  );
}
