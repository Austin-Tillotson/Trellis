import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import type { ViewerState } from '../viewer/useViewer';
import styles from './Greeting.module.css';
import { formatLongDate, greetingFor } from './timeOfDay';

/**
 * The dashboard's page header: "Good morning, Jordan", then title · department · today's date.
 * Shows a placeholder while the signed-in person loads, and an error with Try again if that fails.
 */
export function Greeting({ viewerState }: { viewerState: ViewerState }) {
  const { viewer, loading, error, retry } = viewerState;
  // The time when the page opened. Good enough for a greeting; it doesn't tick over at noon.
  const [now] = useState(() => new Date());

  if (viewer) {
    return (
      <div className={styles['greeting']}>
        <h1 className={styles['greeting__title']}>
          {greetingFor(now)}, {viewer.preferredFirstName}
        </h1>
        <p className={styles['greeting__subtitle']}>
          {viewer.jobTitle} · {viewer.department.name} · {formatLongDate(now)}
        </p>
      </div>
    );
  }

  if (error && !loading) {
    return (
      <div className={styles['greeting']}>
        <h1 className={styles['greeting__title']}>Home</h1>
        <div role="alert" className={styles['greeting__error']}>
          Couldn’t load your dashboard.
          <Button size="sm" icon={RefreshCw} onClick={retry}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles['greeting']} aria-busy="true">
      <span className={styles['greeting__skeleton-title']} />
      <span className={styles['greeting__skeleton-subtitle']} />
      <span className="visually-hidden" role="status">
        Loading your dashboard
      </span>
    </div>
  );
}
