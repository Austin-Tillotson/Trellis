import { WifiOff } from 'lucide-react';
import { Icon } from '../ui/Icon';
import { useOnline } from '../../lib/useOnline';
import styles from './OfflineBanner.module.css';

/**
 * A slim note above the page while the browser is offline, so failing requests make sense. The
 * status region is always there, empty while online, so screen readers announce it when it
 * fills. Queries show their own error and Retry; nothing is queued.
 *
 * @param offline - Overrides the browser's state; only the /dev/ui sandbox passes it.
 */
export function OfflineBanner({ offline }: { offline?: boolean }) {
  const online = useOnline();
  const showMessage = offline ?? !online;
  return (
    <div role="status" className={styles['offline-banner']}>
      {showMessage && (
        <p className={styles['offline-banner__message']}>
          <Icon icon={WifiOff} className={styles['offline-banner__icon']} />
          You’re offline. Changes won’t save until you reconnect.
        </p>
      )}
    </div>
  );
}
