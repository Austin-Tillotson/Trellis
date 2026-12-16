import { BalanceCards } from './BalanceCards';
import { HolidaysCard } from './HolidaysCard';
import { MyRequestsCard } from './MyRequestsCard';
import styles from './MyTimeOffView.module.css';

/**
 * The My time off tab: this year's balances across the top, then the signed-in person's requests
 * beside the company holidays (stacked below 1100px). Each part loads, fails and retries on its own.
 */
export function MyTimeOffView() {
  return (
    <div className={styles['my-time-off']}>
      <BalanceCards />
      <div className={styles['my-time-off__split']}>
        <MyRequestsCard />
        <HolidaysCard />
      </div>
    </div>
  );
}
